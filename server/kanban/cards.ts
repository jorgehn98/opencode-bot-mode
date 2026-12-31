// A card is work followed on the board: giving it to a bot sends it to a session of that bot, marked with
// the card. Its sessions start like an automation's, so they are in the inbox.
import { randomUUID } from "node:crypto"
import type { Database } from "bun:sqlite"
import type { Card, Methods } from "../../contract/types"
import { cardOf, CARD_SESSION, columnOf, START_CARD, type Column } from "../../gui/kanban/column"
import { triggerOf, emptySchedule } from "../../gui/automations/schedule"
import { botDirectory, BotFailure, listBots, readBot } from "../bots/store"
import { reachable, refusal } from "../delegation/errands"
import { NOT_IN_HOME_MEMORY } from "../memory/review"
import { derive, finder, type reporter } from "../sessions/report"
import { isBusy, millis } from "../sessions/time"
import { realPath } from "../storage/files"
import { cardStore, type CardRecord } from "./store"

export const CARD = "card"
const WEEK = 7 * 24 * 60 * 60 * 1000

const COLUMN: Record<Column, string> = { scheduled: "scheduled", queued: "queued", working: "in progress", needs: "needs the user", done: "done" }

const WHEN =
  "Use a card for work to follow on the board: it has a date, waits for another card, goes through several bots, or the user asks for one. To ask a bot for something now, delegate; for what repeats or starts by itself, an automation."

/** "2026-10-27 09:00" as an automation takes it; nothing when it is not a date. */
export const dateOf = (text: string) => {
  const trigger = triggerOf({ ...emptySchedule(), kind: "once", once: text })
  return trigger?.type === "at" && !Number.isNaN(Date.parse(trigger.at)) ? trigger.at : undefined
}

export function kanban(
  ctx: any,
  root: string,
  parts: {
    db: () => Database
    report: ReturnType<typeof reporter>
    /** Writes a bot's configuration before it gets a session. */
    prepare: (bot: string) => Promise<unknown>
    changed: () => Promise<unknown>
  },
) {
  const store = cardStore(parts.db)

  const find = finder(ctx)

  const nameOf = (bot: string | null) => (bot ? (readBot(root, bot).file?.name ?? bot) : "User")

  /** What the card it waited for ended with. */
  const resultBefore = (card: CardRecord) => {
    const before = card.waits_for ? store.get(card.waits_for) : undefined
    return before?.result ? `Result of «${before.title}»:\n${before.result}` : ""
  }

  /** What a session reads of the card it gets: the card, and what was said on it. */
  const brief = (card: CardRecord) => {
    const said = store.log(card.id).filter((entry) => entry.kind === "comment")
    return [
      `Card «${card.title}»`,
      card.description,
      resultBefore(card),
      said.map((entry) => `${nameOf(entry.bot)}: ${entry.text}`).join("\n"),
    ]
      .filter(Boolean)
      .join("\n\n")
  }

  /** What goes with words on a card, which alone do not say that it is open. A bot's ask for no thanks. */
  const noteOf = (card: CardRecord, by: string | null) =>
    `[On the card «${card.title}».${by ? " A comment of another bot: do not reply back unless asked." : ""} When you finish, close it with the card tool: done, with the result in text.]`

  async function removeAlarm(card: CardRecord) {
    if (!card.alarm) return
    await ctx.experimental.automation
      .delete({ automationID: card.alarm })
      .catch((error: any) => console.error(`opencode-bot-mode: could not remove the alarm of ${card.id}`, error))
    const now = store.get(card.id)
    // Removed meanwhile: not written back.
    if (now) store.save({ ...now, alarm: null })
  }

  /** The user may move a card's session out of its bot's folder: the card then neither reads it nor touches it. */
  const atHome = (card: { bot: string }, session: { location: { directory: string } }) =>
    realPath(session.location.directory) === realPath(botDirectory(root, card.bot))

  /**
   * The session a card has with its bot, made if there is none. One the user archived after it worked, or
   * moved, stays as it is. `waiting`: a new one is put away, out of every list until the card starts.
   */
  async function sessionFor(card: CardRecord, asker?: { model?: unknown; agent?: string }, waiting = false) {
    await parts.prepare(card.bot)
    const bot = readBot(root, card.bot)
    if (!bot.file) throw new BotFailure("missing")
    let sessionID = derive(CARD_SESSION, card.id, card.bot)
    let session = await find(sessionID)
    while (session && ((session.time.archived && session.time.idle !== undefined) || !atHome(card, session))) {
      sessionID = derive(CARD_SESSION, sessionID)
      session = await find(sessionID)
    }
    if (session) return session
    const model = bot.file.model ?? asker?.model
    session = await ctx.session.create({
      id: sessionID,
      title: card.title,
      location: { directory: bot.directory },
      metadata: { ...NOT_IN_HOME_MEMORY, bots: { bot: card.bot, card: card.id } },
      ...(asker?.agent ? { agent: asker.agent } : {}),
      ...(model ? { model } : {}),
    })
    if (waiting) await ctx.session.update({ sessionID, archived: true })
    return session
  }

  /** Puts a card's session in sight, marked as the card's, with `said` or else the whole card to read. */
  async function send(card: CardRecord, session: any, said?: string, by: string | null = null) {
    const sessionID = session.id
    const bots = { ...session.metadata?.bots, bot: card.bot, card: card.id }
    await ctx.session.update({
      sessionID,
      // The card may have been renamed while it waited for its date.
      ...(session.time.idle !== undefined ? {} : { title: card.title }),
      archived: false,
      metadata: { ...session.metadata, bots },
    })
    // Not the user writing in the session.
    await ctx.session.prompt({ sessionID, text: said ?? brief(card), metadata: { bots: "card", ...(said ? { note: noteOf(card, by) } : {}) } })
  }

  /** Starts a card that has nothing left to wait for. `asker`: the session that gave it to this bot, if one is at hand. */
  async function start(id: string, asker?: { model?: unknown; agent?: string }) {
    const card = store.get(id)
    if (!card || card.session || card.done) return
    if (card.at && Date.parse(card.at) > Date.now()) return
    if (card.waits_for && !store.get(card.waits_for)?.done) return
    const session = await sessionFor(card, asker)
    if (!store.claim(card, session.id)) return
    // As it is now: its words may have changed while the session was made.
    const taken = store.get(id)!
    try {
      await removeAlarm(taken)
      await send(taken, session)
    } catch (error) {
      store.release(id, session.id)
      throw error
    }
    await parts.changed()
  }

  /** Starts those a failure or a closed service left behind. */
  async function startDue() {
    for (const card of store.all())
      if (!card.session && !card.done)
        await start(card.id).catch((error) => console.error(`opencode-bot-mode: could not start ${card.id}`, error))
  }

  /** Sets a card going: its alarm while its date is to come, or its session. */
  async function launch(id: string, asker?: { model?: unknown; agent?: string }) {
    const card = store.get(id)!
    if (card.at && Date.parse(card.at) > Date.now()) {
      // Its own session schedules it, and outlives the one that asked.
      const session = await sessionFor(card, asker, true)
      const made = await ctx.experimental.automation.create({
        sessionID: session.id,
        name: card.title,
        // With its zone: OpenCode would read a local time in the one the user configured.
        trigger: { type: "at", at: new Date(Date.parse(card.at)).toISOString() },
        action: { type: "code", code: START_CARD, args: { card: id } },
      })
      store.save({ ...store.get(id)!, alarm: made.id })
    } else await start(id, asker)
    await parts.changed()
  }

  /** What a session's model last said. */
  async function lastWords(sessionID: string) {
    const messages = (await ctx.session.context({ sessionID })) as any[]
    for (const message of messages.toReversed()) {
      if (message.type !== "assistant") continue
      const text = message.content.flatMap((part: any) => (part.type === "text" ? [part.text] : [])).join("\n").trim()
      if (text) return text as string
    }
  }

  async function list(): Promise<Card[]> {
    const shown = store.all().filter((card) => !card.done || Date.now() - card.done < WEEK)
    // Each unfinished card's session by its identifier: however many are newer, it is found.
    const found = await Promise.all(
      shown.map(async (card) => {
        const session = !card.done && card.session ? await find(card.session) : undefined
        return session && !session.time.archived && atHome(card, session) ? session : undefined
      }),
    )
    const own = found.filter((session) => session !== undefined)
    // Sessions whose turn ended with something still out: work of their own after one that ended well, or a
    // session they wrote to that is at work. Those at work are among the latest.
    const latest = (await ctx.session.list({ parentID: null, archived: false, limit: 200 })).data as any[]
    const awaited = new Set<string>([
      ...own.flatMap((session) => (session.metadata?.bots?.working && session.outcome === "succeeded" ? [session.id] : [])),
      ...latest.flatMap((session) => (isBusy(session) ? (session.metadata?.bots?.from ?? []) : [])),
    ])
    // What a card that may need the user was told, to read on the board.
    const said = new Map<string, string>()
    for (const card of shown) {
      const session = !card.done && own.find((other) => other.id === card.session)
      const words = session && !isBusy(session) ? await lastWords(session.id) : undefined
      if (words) said.set(card.id, words)
    }
    return shown.map((card) => ({
      id: card.id,
      title: card.title,
      description: card.description,
      bot: card.bot,
      ...(card.at ? { at: card.at, due: Date.parse(card.at) } : {}),
      ...(card.waits_for ? { waitsFor: card.waits_for } : {}),
      ...(card.session ? { session: card.session } : {}),
      ...(card.done ? { done: card.done } : {}),
      ...(card.session && awaited.has(card.session) ? { awaiting: true } : {}),
      ...(said.has(card.id) ? { said: said.get(card.id) } : {}),
      log: store.log(card.id),
    }))
  }

  /** A card's session as the screen reads it to choose the card's column. */
  async function rowOf(card: Card) {
    const sessionID = card.session
    const session = sessionID ? await find(sessionID) : undefined
    if (!session || session.time.archived || !atHome(card, session)) return
    const asked = [...(await ctx.permission.list({ sessionID })), ...(await ctx.session.form.list({ sessionID }))]
    const idle = millis(session.time.idle)
    return { busy: isBusy(session), failed: session.outcome === "failed", asking: asked.map((each: any) => each.id), idle }
  }

  /** The board as the screen shows it, for a model: every card, or one in full. */
  async function read(id?: string) {
    const bots = listBots(root)
    const all = await list()
    if (id && !all.some((card) => card.id === id)) return `There is no card "${id}".`
    const lines = await Promise.all(
      all
        .filter((card) => !id || card.id === id)
        .map(async (card) => {
          const column = columnOf(card, (await rowOf(card)) as any, Date.now(), bots)
          return [
            `${card.id} «${card.title}»: ${nameOf(card.bot)}, ${COLUMN[column]}`,
            card.at ? `date ${card.at.replace("T", " ")}` : "",
            card.waitsFor ? `waits for ${card.waitsFor}` : "",
          ]
            .filter(Boolean)
            .join(", ")
        }),
    )
    if (!id) return lines.join("\n") || "The board has no cards."
    const card = all.find((other) => other.id === id)!
    const result = store.get(id)!.result
    return [
      lines[0],
      card.description,
      ...card.log.map((entry) => `${nameOf(entry.bot)} ${entry.kind}${entry.text ? `: ${entry.text}` : ""}`),
      result ? `Result:\n${result}` : "",
      card.said ? `Last written by its bot:\n${card.said}` : "",
    ]
      .filter(Boolean)
      .join("\n\n")
  }

  /** Who has it changes: whoever the user gives it to starts over, with nothing to wait for. */
  async function restart(card: CardRecord, bot: string) {
    if (card.done) store.note(card.id, null, "reopened", bot)
    await removeAlarm(card)
    // Removed meanwhile.
    if (!store.get(card.id)) return
    store.save({ ...card, bot, at: null, waits_for: null, session: null, alarm: null, done: null, result: null })
    await start(card.id)
  }

  /** The user creating a card, or changing it. */
  async function save(input: Methods["saveCard"]["input"]) {
    const before = input.id ? store.get(input.id) : undefined
    if (input.id && !before) throw new BotFailure("missing")
    const title = input.title.trim()
    const at = input.at ? dateOf(input.at) : undefined
    if (!title || (input.at && !at)) throw new BotFailure("invalid")
    const words = { title, description: input.description.trim() }
    // Once started, its date and what it waited for are past.
    if (before && (before.session || before.done)) {
      store.save({ ...before, ...words })
      if (input.bot !== before.bot) {
        store.note(before.id, null, "passed", input.bot)
        // The one that had it stops before the other starts.
        const running = before.session && !before.done ? await find(before.session) : undefined
        if (running && atHome(before, running)) await ctx.session.interrupt({ sessionID: running.id })
        await restart({ ...before, ...words }, input.bot)
      }
      await parts.changed()
      return before.id
    }
    const card: CardRecord = {
      id: before?.id ?? `card_${randomUUID().slice(0, 8)}`,
      ...words,
      bot: input.bot,
      at: at ?? null,
      // One removed meanwhile is nothing to wait for.
      waits_for: input.waitsFor && store.get(input.waitsFor) ? input.waitsFor : null,
      session: null,
      alarm: before?.alarm ?? null,
      done: null,
      creator: before?.creator ?? null,
      result: null,
    }
    store.save(card)
    if (before) await removeAlarm(card)
    else store.note(card.id, null, "created")
    await launch(card.id)
    return card.id
  }

  /**
   * A comment on a card, of the user's or of a bot's (`by`). The bot that has the card reads it in its
   * session, and goes on or does it again; one not started yet reads it when it starts.
   */
  async function say(id: string, said: string, by: string | null = null) {
    store.note(id, by, "comment", said)
    const card = store.get(id)!
    if (card.session || card.done) {
      // Its session is not let go, so that comments made at once each get there.
      const session = await sessionFor(card)
      const before = store.resume(card, session.id)
      if (before) {
        if (before.done) store.note(id, by, "reopened", card.bot)
        const words = by ? `${nameOf(by)} commented: ${said}` : said
        // A session made now has read nothing of the card: it gets all of it, the comment included.
        await send(card, session, before.session === session.id ? words : undefined, by)
      }
    }
    await parts.changed()
  }

  /** The user's comment, from the board. */
  async function comment({ id, text }: Methods["commentCard"]["input"]) {
    const card = store.get(id)
    const said = text.trim()
    if (!card) throw new BotFailure("missing")
    if (!said) throw new BotFailure("invalid")
    await say(id, said)
  }

  /** Out of the board, its session stopped and archived. What waited for it waits no more. */
  async function remove(id: string) {
    const card = store.get(id)
    if (!card) return
    await removeAlarm(card)
    const session = card.session ? await find(card.session) : undefined
    if (session && atHome(card, session)) {
      await ctx.session.interrupt({ sessionID: card.session })
      await ctx.session.update({ sessionID: card.session, archived: true })
    }
    const waiting = store.waiting(id)
    store.remove(id)
    // All let go before any starts, which takes a while.
    for (const other of waiting) store.save({ ...other, waits_for: null })
    for (const other of waiting)
      await start(other.id).catch((error) => console.error(`opencode-bot-mode: could not start ${other.id}`, error))
    await parts.changed()
  }

  /** What a model does with cards. */
  async function use(from: string, input: any, context: { sessionID: string; messageID: string; id: string }) {
    if (input.action === "list") return read(input.id)
    const session = await ctx.session.get({ sessionID: context.sessionID })
    const held = store.get(cardOf(session) ?? "")
    // The session's card is its own only while its bot is the one asking.
    const mine = held?.bot === from ? held : undefined
    const date = input.date === undefined ? undefined : dateOf(input.date)
    if (input.date !== undefined && !date) return "Write the date as YYYY-MM-DD HH:MM."
    const may = [from, ...reachable(root, from).map((bot) => bot.id)]

    if (input.action === "create") {
      const to: string = input.bot ?? from
      if (!input.title?.trim()) return "A card needs a title."
      if (!may.includes(to)) return refusal("give a card to", to, may)
      if (input.waits_for && !store.get(input.waits_for)) return `There is no card "${input.waits_for}".`
      // The same call run twice makes one card.
      const id = derive("card_", context.sessionID, context.messageID, context.id).slice(0, 13)
      if (store.get(id)) return `Created the card ${id}.`
      store.save({
        id,
        title: input.title.trim(),
        description: input.description?.trim() ?? "",
        bot: to,
        at: date ?? null,
        waits_for: input.waits_for ?? null,
        session: null,
        alarm: null,
        done: null,
        creator: session.parentID ?? session.id,
        result: null,
      })
      store.note(id, from, "created")
      await launch(id, session)
      return `Created the card ${id}, for ${nameOf(to)}.`
    }

    // On its own card, a comment is only a note; on any other, whoever has it reads it.
    // Without `id`, the session's own card: one that has since passed on is read by who has it now.
    const target: string | undefined = input.id ?? held?.id
    const other = target && !(target === mine?.id && mine?.session === context.sessionID)
    if (input.action === "comment" && other) {
      const card = store.get(target)
      if (!card) return `There is no card "${target}".`
      if (!may.includes(card.bot)) return refusal("comment on a card of", card.bot, may)
      if (!input.text?.trim()) return "Say what to note."
      await say(card.id, input.text.trim(), from)
      const when = card.session || card.done ? "" : " when the card starts"
      return `Commented on the card ${card.id}: ${nameOf(card.bot)} reads it${when}.`
    }

    if (!mine) return held ? "This card is no longer yours." : "This session has no card."
    if (input.action === "comment") {
      if (!input.text?.trim()) return "Say what to note."
      store.note(mine.id, from, "comment", input.text.trim())
      await parts.changed()
      return "Noted on the card."
    }
    if (mine.session !== context.sessionID || mine.done) return "This card is no longer yours."

    if (input.action === "done") {
      const result = input.text?.trim()
      if (!result) return "Say the result in text: it goes to whoever asked for the card."
      store.note(mine.id, from, "comment", result)
      store.note(mine.id, from, "done")
      const done = Date.now()
      store.save({ ...mine, done, result })
      await parts.changed()
      if (mine.creator)
        await parts
          .report(mine.creator, {
            id: derive("msg_", "card", mine.id, String(done)),
            text: `${nameOf(from)} finished «${mine.title}»:\n\n${result}`,
            description: nameOf(from),
          })
          .catch((error) => console.error(`opencode-bot-mode: could not report ${mine.id}`, error))
      for (const other of store.waiting(mine.id))
        await start(other.id).catch((error) => console.error(`opencode-bot-mode: could not start ${other.id}`, error))
      return "The card is done."
    }

    const to: string = input.bot ?? from
    if (to === from && !date) return "Name another bot, or a date."
    if (!may.includes(to)) return refusal("give a card to", to, may)
    if (input.text?.trim()) store.note(mine.id, from, "comment", input.text.trim())
    if (to !== from) store.note(mine.id, from, "passed", to)
    store.save({ ...mine, bot: to, at: date ?? null, session: null })
    await launch(mine.id, session)
    return date ? `The card is scheduled for ${input.date}.` : `${nameOf(to)} has the card now.`
  }

  const text = { type: "string" }
  const schema = {
    type: "object" as const,
    properties: {
      action: { type: "string", enum: ["create", "list", "comment", "pass", "done"] },
      id: text,
      title: text,
      description: text,
      bot: text,
      date: { ...text, description: "YYYY-MM-DD HH:MM" },
      waits_for: text,
      text,
    },
    required: ["action"],
    additionalProperties: false,
  }

  /** Before a turn of a card's session ends: whether work of its own is still out. */
  async function idle(sessionID: string, background: ReadonlyArray<{ kind: string }>) {
    const session = await find(sessionID)
    const marks = session?.metadata?.bots
    if (!session || !cardOf(session) || session.parentID) return
    // Not commands: a server one leaves running never ends.
    const working = background.some((job) => job.kind !== "shell")
    if (working === !!marks.working) return
    await ctx.session.update({ sessionID, metadata: { ...session.metadata, bots: { ...marks, working } } })
  }

  /** What a model reads about the tool, with who can be given a card as it is now. */
  function describe(from: string) {
    const bots = reachable(root, from).map((bot) => `- ${bot.id}: ${nameOf(bot.id)}`)
    return [
      `Cards of the board. ${WHEN}`,
      "create: a new card for yourself or another bot, with an optional date or the card it waits for. It is worked on in a session of its own.",
      "list: the cards on the board with their column; with `id`, that card in full. It only reads.",
      "In the session of a card: when the work is finished, call done, or the card stays unfinished; if you need the user, ask and end your turn.",
      "done: finished; text says the result, which goes back to the chat that asked for the card. comment: notes text on the card; with the `id` of another card, its bot reads it and goes on, and a finished card is open again. pass: gives the card to another bot (text says what is left), or with a date leaves it for then.",
      ...(bots.length ? ["Other bots you can give a card to:", ...bots] : []),
    ].join("\n")
  }

  const addTools = (from: string) =>
    ctx.tool.transform((editor: any) => {
      editor.add({
        name: CARD,
        description: WHEN,
        input: schema,
        options: { codemode: false },
        execute: async (input: any, context: any) => ({ content: await use(from, input, context) }),
      })
      editor.add({
        name: "start_card",
        description: "Starts a card whose date has come. Its alarm calls it.",
        input: { type: "object", properties: { card: text }, required: ["card"], additionalProperties: false },
        options: { namespace: "bots", codemode: true },
        execute: async ({ card }: { card: string }, context: { sessionID: string }) => {
          await start(card, await find(context.sessionID))
          return { content: `Started ${card}` }
        },
      })
    })

  /** Whether a card's session is one to keep: its card is not finished. */
  const open = (id: string) => store.get(id)?.done === null

  return { list, save, comment, remove, startDue, idle, describe, addTools, open }
}
