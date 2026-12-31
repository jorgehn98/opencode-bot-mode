// Errands: messages between bots' sessions, as OpenCode's between sessions, with the bot chosen first.
// Nothing is kept about them: whoever wants an answer asks for it in the message.
import { ERRAND_SESSION } from "../automations/inbox"
import { botAt, readBot, GENERAL, listBots } from "../bots/store"
import { readGroup } from "../groups/store"
import { NOT_IN_HOME_MEMORY } from "../memory/review"
import { derive, finder } from "../sessions/report"
import { unattended } from "../sessions/unattended"

export const DELEGATE = "delegate"

/** The bots `from` may ask: General, all of them; the others, those of their group, those of none, and General. */
export function reachable(root: string, from: string) {
  const groupOf = (group?: string) => (group ? readGroup(root, group)?.id : undefined)
  const mine = groupOf(readBot(root, from).file?.group)
  return listBots(root).filter((bot) => {
    const group = groupOf("group" in bot ? bot.group : undefined)
    return !bot.broken && bot.id !== from && (from === GENERAL || bot.id === GENERAL || !group || group === mine)
  })
}

/** Says who it may be instead, so that the model does not go looking for why. */
export const refusal = (what: string, to: string, may: string[]) =>
  `You cannot ${what} a bot "${to}". ${may.length ? `You can ${what}: ${may.join(", ")}.` : `There is no bot you can ${what}.`}`

/** What the model reads about the tool. */
export function delegateDescription(root: string, from: string) {
  return [
    "Asks a bot for something now, with a message to a session of its own: a new one of `bot`, or the one of `sessionID`. Pass the returned sessionID to continue that specific session. It sees nothing of this chat, so say all it needs.",
    "The other session does not answer by itself. If you want its answer, ask in `prompt` for it to be sent to you: it reads your session's ID and sends it with this tool.",
    'A new session can have a `title` and a `model` ("providerID/modelID" or "providerID/modelID#variant"; the bot\'s by default). A message into a session goes in at once; `queue` waits until its current work is done. A session that has written to you can always be answered.',
    "For work to follow on the board, use a card; for what repeats or starts by itself, an automation.",
    "The bots you can ask:",
    ...[from, ...reachable(root, from).map((bot) => bot.id)].map((id) => {
      if (id === from) return `- ${id}: yourself, in another session`
      const { name, description } = readBot(root, id).file!
      return `- ${id}: ${name}${description ? `. ${description}` : ""}`
    }),
  ].join("\n")
}

interface Errand {
  prompt: string
  bot?: string
  sessionID?: string
  title?: string
  model?: string
  queue?: boolean
}

export function errands(ctx: any, root: string) {
  const find = finder(ctx)

  /** "providerID/modelID" or "providerID/modelID#variant", as a model OpenCode has; nothing when it has not. */
  async function modelOf(ref: string) {
    const [, providerID, id, variant] = /^([^/#]+)\/([^#]+)(?:#(.+))?$/.exec(ref) ?? []
    const found = (await ctx.model.list()).data.find((model: any) => model.providerID === providerID && model.id === id)
    if (!found || (variant && !found.variants.some((each: any) => each.id === variant))) return
    return { providerID, id, ...(variant ? { variant } : {}) }
  }

  async function send(from: string, prepare: (bot: string) => Promise<unknown>, input: Errand, context: any) {
    const requester = await ctx.session.get({ sessionID: context.sessionID })
    // A subagent's answer belongs in the chat that started it.
    const origin: string = requester.parentID ?? requester.id
    const may = [from, ...reachable(root, from).map((bot) => bot.id)]
    let session = input.sessionID ? await find(input.sessionID) : undefined
    const to = input.sessionID ? session && botAt(root, session.location.directory) : input.bot

    if (input.sessionID) {
      if (input.title || input.model) return "`title` and `model` are for a new session: leave them out, or leave out `sessionID`."
      if (!to || !readBot(root, to).file || session.parentID || session.id === origin)
        return `There is no other bot session "${input.sessionID}".`
      if (session.time.archived) return "That session is archived: nobody would read it."
      const wrote: string[] = requester.metadata?.bots?.from ?? []
      if (!may.includes(to) && !wrote.includes(session.id)) return refusal("ask", to, may)
    } else {
      if (!to) return "Say which `bot`, or the `sessionID` to go on in."
      if (!may.includes(to)) return refusal("ask", to, may)
    }
    const model = input.model ? await modelOf(input.model) : undefined
    if (input.model && !model) return `There is no model "${input.model}".`

    await prepare(to)
    const target = readBot(root, to)
    // The same call run twice makes one session and sends one message.
    const seed = [requester.id, context.messageID, context.id]
    if (!session) {
      const chosen = model ?? target.file!.model ?? requester.model
      session = await ctx.session.create({
        id: derive(ERRAND_SESSION, ...seed),
        // As OpenCode names a subagent's session: by what it was asked.
        title: input.title ?? input.prompt.trim().split("\n")[0]!.slice(0, 60),
        location: { directory: target.directory },
        // Asked for by work nobody is in front of, so nobody is in front of this either.
        metadata: { ...NOT_IN_HOME_MEMORY, bots: { bot: to, ...((await unattended(find, requester.id)) ? { unattended: true } : {}) } },
        ...(requester.agent ? { agent: requester.agent } : {}),
        ...(chosen ? { model: chosen } : {}),
      })
    }
    // Whoever writes to a session can be answered from it. Read just before writing: others write to it too.
    session = (await find(session.id)) ?? session
    const wrote = [...new Set([...(session.metadata?.bots?.from ?? []), origin])]
    await ctx.session.update({
      sessionID: session.id,
      metadata: { ...session.metadata, bots: { ...session.metadata?.bots, bot: to, from: wrote } },
    })
    const asker = readBot(root, from).file?.name ?? from
    await ctx.session.prompt({
      id: derive("msg_", ...seed),
      sessionID: session.id,
      text: `${asker}:\n\n${input.prompt}`,
      // As `session.prompt` does: into the work at hand, unless it is to wait for it.
      delivery: input.queue ? "queue" : "steer",
      // OpenCode's notice, with the bot.
      metadata: { bots: "errand", note: `[From session ${origin}, of the bot ${asker} — respond normally here, do not reply back unless asked]` },
    })
    return `Sent to ${target.file!.name}, session ${session.id}. If you asked for an answer, it will arrive here as a message: end your turn now and do not look for it.`
  }

  const addTool = (from: string, prepare: (bot: string) => Promise<unknown>) =>
    ctx.tool.transform((editor: any) =>
      editor.add({
        name: DELEGATE,
        description: "Asks a bot for something now.",
        input: {
          type: "object",
          properties: {
            bot: { type: "string" },
            prompt: { type: "string" },
            sessionID: { type: "string" },
            title: { type: "string" },
            model: { type: "string" },
            queue: { type: "boolean" },
          },
          required: ["prompt"],
          additionalProperties: false,
        },
        options: { codemode: false },
        execute: async (input: Errand, context: any) => ({ content: await send(from, prepare, input, context) }),
      }),
    )

  return { addTool }
}
