import { expect, test } from "bun:test"
import { apply, botDot, byDay, dot, moved, ordered, type Row } from "../../gui/sessions/state"

const row = (id: string, extra: Partial<Row> = {}): Row => ({
  id,
  bot: "sales",
  title: id,
  updated: 0,
  busy: false,
  failed: false,
  unseen: false,
  unread: false,
  asking: [],
  ...extra,
})

test("the pinned ones in their order, then the newest", () => {
  const rows = [
    row("old", { updated: 1 }),
    row("new", { updated: 9 }),
    row("second", { pinned: 2 }),
    row("first", { pinned: 1 }),
  ]
  expect(ordered(rows).map((r) => r.id)).toEqual(["first", "second", "new", "old"])
})

test("what needs the user weighs more than work, a failure or something unseen", () => {
  expect(dot([row("a", { asking: ["per_1"], busy: true })])).toBe("needs")
  expect(dot([row("a", { busy: true }), row("b", { unseen: true, failed: true })])).toBe("working")
  expect(dot([row("a", { unseen: true, failed: true })])).toBe("failed")
  expect(dot([row("a", { unread: true })])).toBe("unseen")
  expect(dot([row("a", { failed: true })])).toBeUndefined()
})

test("follows a turn from its start to being seen", () => {
  let rows = new Map([["a", row("a")]])
  const send = (type: string, data: object = {}) => apply(rows, type, { sessionID: "a", ...data }, 100)
  expect(send("session.execution.started")).toBe(true)
  expect(dot([...rows.values()])).toBe("working")
  send("permission.asked", { id: "per_1" })
  expect(dot([...rows.values()])).toBe("needs")
  send("permission.replied", { requestID: "per_1" })
  send("session.execution.succeeded", { eventCreated: 90 })
  expect(dot([...rows.values()])).toBe("unseen")
  // A view of an earlier turn does not cover this one.
  send("session.viewed", { idle: 50 })
  expect(dot([...rows.values()])).toBe("unseen")
  send("session.viewed", { idle: 90 })
  expect(dot([...rows.values()])).toBeUndefined()
})

test("an answer clears a question that was only known from OpenCode's list", () => {
  const rows = new Map([["a", row("a", { asking: ["waiting-question"] })]])
  apply(rows, "form.replied", { id: "frm_1", sessionID: "a" }, 1)
  expect(dot([...rows.values()])).toBeUndefined()
})

test("says nothing changed while the model writes", () => {
  const rows = new Map([["a", row("a", { busy: true })]])
  for (const type of ["session.text.delta", "session.tool.called", "session.step.ended", "session.usage.updated"])
    expect(apply(rows, type, { sessionID: "a" }, 1)).toBe(false)
})

test("takes renames, archiving, deletion and questions", () => {
  const rows = new Map([["a", row("a")]])
  apply(rows, "session.metadata.updated", { sessionID: "a", metadata: { bots: { pinned: 2, unread: true } } }, 1)
  expect(rows.get("a")).toMatchObject({ pinned: 2, unread: true })
  // Unpinning saves `null`.
  apply(rows, "session.metadata.updated", { sessionID: "a", metadata: { bots: { pinned: null } } }, 1)
  expect(rows.get("a")!.pinned).toBeUndefined()
  apply(rows, "session.metadata.updated", { sessionID: "a", metadata: {} }, 1)
  expect(rows.get("a")).toMatchObject({ pinned: undefined, unread: false })
  apply(rows, "session.renamed", { sessionID: "a", title: "Named" }, 1)
  expect(rows.get("a")!.title).toBe("Named")
  apply(rows, "form.created", { form: { id: "frm_1", sessionID: "a" } }, 1)
  expect(dot([...rows.values()])).toBe("needs")
  apply(rows, "form.cancelled", { id: "frm_1", sessionID: "a" }, 1)
  expect(dot([...rows.values()])).toBeUndefined()
  apply(rows, "session.archived", { sessionID: "a" }, 1)
  expect(rows.has("a")).toBe(false)
})

test("a dragged pinned session lands before or after the one it is dropped on", () => {
  expect(moved(["a", "b", "c"], "c", "a", false)).toEqual(["c", "a", "b"])
  expect(moved(["a", "b", "c"], "a", "b", true)).toEqual(["b", "a", "c"])
  expect(moved(["a", "b"], "a", "a", true)).toBeUndefined()
  expect(moved(["a", "b"], "elsewhere", "a", true)).toBeUndefined()
})

test("a folded bot shows the states of its chats, the two that matter most", () => {
  const unread = row("a", { unseen: true })
  expect(botDot([unread, row("b", { unread: true }), row("c")])).toEqual(["unseen"])
  expect(botDot([unread, row("b", { busy: true })])).toEqual(["working", "unseen"])
  expect(botDot([unread, row("b", { busy: true }), row("c", { asking: ["x"] })])).toEqual(["needs", "working"])
  expect(botDot([unread, row("b", { busy: true, pinned: 1 })])).toEqual(["unseen"])
  expect(botDot([row("a", { busy: true, pinned: 1 })])).toEqual([])
})

test("Home groups by day, with the pinned apart and a limit on the rest", () => {
  const now = new Date(2027, 0, 10, 12).getTime()
  const at = (day: number, hour = 9) => new Date(2027, 0, day, hour).getTime()
  const rows = [
    row("late", { updated: at(9, 23) }),
    row("early", { updated: at(10, 1) }),
    row("noon", { updated: at(10, 11) }),
    row("last-week", { updated: at(3) }),
    row("pinned", { pinned: 1, updated: at(10) }),
  ]
  const ids = (groups: ReturnType<typeof byDay>) => Object.values(groups).map((group) => group.map((each) => each.id))
  expect(ids(byDay(rows, now))).toEqual([["pinned"], ["noon", "early"], ["late"], ["last-week"]])
  expect(ids(byDay(rows, now, 2))).toEqual([["pinned"], ["noon", "early"], [], []])
})

test("yesterday is the day before, also when the day lasted 25 hours", () => {
  const zone = process.env.TZ
  process.env.TZ = "Europe/Madrid"
  const now = new Date(2026, 9, 25, 23, 30).getTime()
  const groups = byDay([row("today", { updated: new Date(2026, 9, 25, 9).getTime() }), row("before", { updated: new Date(2026, 9, 24, 9).getTime() })], now)
  process.env.TZ = zone
  expect([groups.today.map((each) => each.id), groups.yesterday.map((each) => each.id)]).toEqual([["today"], ["before"]])
})
