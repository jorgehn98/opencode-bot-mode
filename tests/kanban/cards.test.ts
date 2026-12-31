import { join } from "node:path"
import { expect, test } from "bun:test"
import { kanban } from "../../server/kanban/cards"
import { cardStore } from "../../server/kanban/store"
import { createBot } from "../../server/bots/store"
import { derive } from "../../server/sessions/report"
import { CARD_SESSION } from "../../gui/kanban/column"
import { openDatabase } from "../../server/storage/database"
import { temporaryFolder } from "../temporary"

const folder = temporaryFolder()

test("reads an unfinished card's session however many are newer, and not an archived one", async () => {
  const db = openDatabase(join(folder(), "bots.db"))
  const store = cardStore(() => db)
  const location = { directory: join(folder(), "bots", "general") }
  const session = (id: string, more: object = {}) => ({ id, location, time: { idle: 2, busy: 1 }, ...more })
  const sessions = [
    session("ses_said"),
    session("ses_waiting", { outcome: "succeeded", metadata: { bots: { working: true } } }),
    session("ses_away", { time: { idle: 2, busy: 1, archived: 3 } }),
    session("ses_moved", { location: { directory: folder() } }),
  ]
  for (const { id } of sessions)
    store.save({ id, title: id, description: "", bot: "general", at: null, waits_for: null, session: id, alarm: null, done: null, creator: null, result: null })
  // Every place of OpenCode's list is taken by newer sessions.
  const ctx = {
    session: {
      list: async () => ({ data: [] }),
      get: async ({ sessionID }: { sessionID: string }) => sessions.find((each) => each.id === sessionID),
      context: async () => [{ type: "assistant", content: [{ type: "text", text: "Last words" }] }],
    },
  }
  const cards = await kanban(ctx, folder(), { db: () => db } as any).list()
  expect(cards.map((card) => [card.id, card.said, card.awaiting])).toEqual([
    ["ses_said", "Last words", undefined],
    ["ses_waiting", "Last words", true],
    ["ses_away", undefined, undefined],
    ["ses_moved", undefined, undefined],
  ])
})

test("two comments made at once both reach the card's session, under way or finished", async () => {
  const root = folder()
  const db = openDatabase(join(root, "bots.db"))
  const store = cardStore(() => db)
  const bot = createBot(root, { name: "Writer", description: "" }, () => {})
  const card = { description: "", bot, at: null, waits_for: null, alarm: null, creator: null, result: null }
  store.save({ ...card, id: "card_under", title: "Under way", session: null, done: null })
  store.save({ ...card, id: "card_over", title: "Finished", session: null, done: null })
  const sessions = new Map<string, any>()
  const prompts: [string, string][] = []
  const ctx = {
    session: {
      get: async ({ sessionID }: { sessionID: string }) => sessions.get(sessionID),
      create: async (input: any) => {
        if (!sessions.has(input.id)) sessions.set(input.id, { ...input, time: {} })
        return sessions.get(input.id)
      },
      update: async () => {},
      prompt: async ({ sessionID, text }: { sessionID: string; text: string }) => void prompts.push([sessions.get(sessionID).title, text]),
    },
  }
  const board = kanban(ctx, root, { db: () => db, prepare: async () => {}, changed: async () => {} } as any)
  // Their sessions, as a first comment on a card already claimed makes them.
  for (const id of ["card_under", "card_over"]) store.claim(store.get(id)!, derive(CARD_SESSION, id, bot))
  for (const id of ["card_under", "card_over"]) await board.comment({ id, text: "Start" })
  store.save({ ...store.get("card_over")!, done: Date.now() })
  prompts.length = 0

  await Promise.all(["card_under", "card_over"].flatMap((id) => ["One", "Two"].map((text) => board.comment({ id, text }))))
  for (const title of ["Under way", "Finished"]) {
    const read = prompts.filter(([to]) => to === title).map(([, text]) => text)
    expect(read.sort()).toEqual(["One", "Two"])
  }
  expect(store.log("card_over").filter((entry) => entry.kind === "reopened")).toHaveLength(1)
})

/** A board with one bot, over an OpenCode that records what is asked of it. */
function board() {
  const root = folder()
  const db = openDatabase(join(root, "bots.db"))
  const store = cardStore(() => db)
  const bot = createBot(root, { name: "Writer", description: "" }, () => {})
  const sessions = new Map<string, any>()
  const asked: string[] = []
  const alarms: any[] = []
  const read = new Set<string>()
  let failing = 0
  let held: Promise<void> | undefined
  const ctx = {
    session: {
      get: async ({ sessionID }: { sessionID: string }) => sessions.get(sessionID),
      create: async (input: any) => {
        if (!sessions.has(input.id)) sessions.set(input.id, { ...input, time: {} })
        return sessions.get(input.id)
      },
      update: async ({ sessionID, archived }: any) => void (archived && asked.push(`archive ${sessionID}`)),
      prompt: async ({ id, text }: { id?: string; text: string }) => {
        if (failing-- > 0) throw new Error("down")
        // As OpenCode: a message sent again with its identifier starts nothing.
        if (id && read.has(id)) return
        if (id) read.add(id)
        asked.push(text)
      },
      interrupt: async ({ sessionID }: { sessionID: string }) => {
        asked.push(`interrupt ${sessionID}`)
        const wait = held
        held = undefined
        await wait
      },
    },
    experimental: { automation: { create: async (input: any) => (alarms.push(input), { id: "aut" }), delete: async () => {} } },
  }
  const parts = { db: () => db, prepare: async (_: string) => {}, changed: async () => {} }
  const card = { description: "", bot, at: null, waits_for: null, session: null, alarm: null, done: null, creator: null, result: null }
  const fail = (times: number) => void (failing = times)
  /** The next interruption waits until what this answers is called. */
  const hold = () => {
    let resume!: () => void
    held = new Promise<void>((done) => (resume = done))
    return resume
  }
  return { root, store, bot, sessions, asked, alarms, fail, hold, parts, card, kanban: kanban(ctx, root, parts as any) }
}

test("cards left behind start: past their date, or done waiting", async () => {
  const { store, asked, card, kanban } = board()
  store.save({ ...card, id: "card_past", title: "Past", at: "2020-01-01T09:00" })
  store.save({ ...card, id: "card_first", title: "First", done: 1, result: "Done" })
  store.save({ ...card, id: "card_free", title: "Free", waits_for: "card_first" })
  store.save({ ...card, id: "card_later", title: "Later", at: "2999-01-01T09:00" })
  store.save({ ...card, id: "card_held", title: "Held", waits_for: "card_later" })
  await kanban.startDue()
  await kanban.startDue()
  expect(asked.map((text) => text.split("\n")[0])).toEqual(["Card «Past»", "Card «Free»"])
})

test("the alarm carries its zone, and a card changed while its session is made is not started", async () => {
  const { store, bot, alarms, parts, card, kanban } = board()
  await kanban.save({ title: "Later", description: "", bot, at: "2999-01-01 09:00" })
  expect(alarms[0].trigger).toEqual({ type: "at", at: new Date(2999, 0, 1, 9).toISOString() })
  store.save({ ...card, id: "card_past", title: "Past", at: "2020-01-01T09:00" })
  parts.prepare = async () => store.save({ ...store.get("card_past")!, at: "2999-01-01T09:00" })
  await kanban.startDue()
  expect(store.get("card_past")!.session).toBeNull()
})

test("a session the user moved away is not interrupted or archived, and reopening drops the old result", async () => {
  const { root, store, sessions, asked, card, kanban } = board()
  store.save({ ...card, id: "card_moved", title: "Moved", session: "ses_away" })
  sessions.set("ses_away", { id: "ses_away", location: { directory: root }, time: {} })
  await kanban.remove("card_moved")
  expect(asked).toEqual([])
  store.save({ ...card, id: "card_done", title: "Done", done: Date.now(), result: "Old" })
  await kanban.comment({ id: "card_done", text: "Again" })
  expect(store.get("card_done")).toMatchObject({ done: null, result: null })
})

test("a card whose sending fails is started again", async () => {
  const { store, asked, fail, card, kanban } = board()
  store.save({ ...card, id: "card_free", title: "Free" })
  fail(1)
  await kanban.startDue()
  expect(store.get("card_free")!.session).toBeNull()
  await kanban.startDue()
  expect(store.get("card_free")!.session).not.toBeNull()
  expect(asked).toHaveLength(1)
})

test("a card left for a date and then freed of it reaches the session that already had it", async () => {
  const { store, bot, asked, card, kanban } = board()
  store.save({ ...card, id: "card_back", title: "Back" })
  await kanban.startDue()
  // As the bot leaves it for later.
  store.save({ ...store.get("card_back")!, session: null, at: "2999-01-01T09:00" })
  await kanban.save({ id: "card_back", title: "Back", description: "", bot })
  expect(asked.filter((text) => text.startsWith("Card «Back»"))).toHaveLength(2)
})

test("a card removed while it passes to another bot does not come back", async () => {
  const { root, store, bot, sessions, asked, card, kanban, hold } = board()
  const other = createBot(root, { name: "Other", description: "" }, () => {})
  store.save({ ...card, id: "card_gone", title: "Gone", session: "ses_gone" })
  sessions.set("ses_gone", { id: "ses_gone", location: { directory: join(root, "bots", bot) }, time: {} })
  const resume = hold()
  const saving = kanban.save({ id: "card_gone", title: "Gone", description: "", bot: other })
  await Bun.sleep(0)
  await kanban.remove("card_gone")
  resume()
  await saving
  expect(store.get("card_gone")).toBeUndefined()
  expect(asked.filter((text) => text.startsWith("Card"))).toEqual([])
})

test("all the cards that waited for a removed one are let go before any starts", async () => {
  const { store, card, kanban, parts } = board()
  store.save({ ...card, id: "card_first", title: "First", at: "2999-01-01T09:00" })
  store.save({ ...card, id: "card_a", title: "A", waits_for: "card_first" })
  store.save({ ...card, id: "card_b", title: "B", waits_for: "card_first" })
  const seen: (string | null)[][] = []
  parts.prepare = async () => void seen.push(["card_a", "card_b"].map((id) => store.get(id)!.waits_for))
  await kanban.remove("card_first")
  expect(seen).toEqual([[null, null], [null, null]])
})
