import { expect, test } from "bun:test"
import type { Card } from "../../contract/types"
import { columnOf, waitsOn } from "../../gui/kanban/column"
import { dateOf } from "../../server/kanban/cards"
import type { Row } from "../../gui/sessions/state"

const card = (extra: Partial<Card> = {}): Card => ({ id: "c", title: "c", description: "", bot: "sales", log: [], ...extra })
const session = (extra: Partial<Row> = {}): Row => ({
  id: "s",
  bot: "sales",
  title: "c",
  updated: 0,
  busy: false,
  failed: false,
  unseen: false,
  unread: false,
  asking: [],
  ...extra,
})
const started = card({ session: "s" })

test("before its session, a card waits for its date or in the queue", () => {
  expect(columnOf(card({ due: 200 }), undefined, 100)).toBe("scheduled")
  expect(columnOf(card({ waitsFor: "other" }), undefined, 100)).toBe("queued")
  // Its date passed and it still waits for the other.
  expect(columnOf(card({ due: 50, waitsFor: "other" }), undefined, 100)).toBe("queued")
})

test("only the bot finishes a card: a turn that ends, fails or asks leaves it needing the user", () => {
  expect(columnOf(started, session({ busy: true }), 0)).toBe("working")
  expect(columnOf(started, session({ idle: 1 }), 0)).toBe("needs")
  expect(columnOf(started, session({ failed: true }), 0)).toBe("needs")
  expect(columnOf(started, session({ busy: true, asking: ["form"] }), 0)).toBe("needs")
  // Its session archived or deleted.
  expect(columnOf(started, undefined, 0)).toBe("needs")
  expect(columnOf(card({ session: "s", done: 5 }), session({ busy: true }), 10)).toBe("done")
})

test("waiting for another bot's answer is not needing the user", () => {
  expect(columnOf(card({ session: "s", awaiting: true }), session({ idle: 1 }), 0)).toBe("working")
})

test("asking the user weighs more than waiting for an answer, and a failed turn waits for nothing", () => {
  const awaiting = card({ session: "s", awaiting: true })
  expect(columnOf(awaiting, session({ busy: true, asking: ["form"] }), 0)).toBe("needs")
  expect(columnOf(awaiting, session({ idle: 1, failed: true }), 0)).toBe("needs")
})

test("an unfinished card whose bot was deleted needs the user", () => {
  const left = [{ id: "other" }]
  expect(columnOf(card({ due: 200 }), undefined, 100, left)).toBe("needs")
  expect(columnOf(card({ waitsFor: "x" }), undefined, 100, left)).toBe("needs")
  expect(columnOf(card({ done: 5 }), undefined, 100, left)).toBe("done")
  expect(columnOf(card({ due: 200 }), undefined, 100, [{ id: "sales" }])).toBe("scheduled")
})

test("an impossible date is no date", () => {
  expect(dateOf("2026-10-27 09:00")).toBe("2026-10-27T09:00")
  expect(dateOf("2026-27-10 09:00")).toBe(undefined)
})

test("a card waits for those its own waits for", () => {
  const cards = [card({ id: "a" }), card({ id: "b", waitsFor: "a" }), card({ id: "c", waitsFor: "b" })]
  expect(cards.map((each) => waitsOn(each, "a", cards))).toEqual([false, true, true])
})
