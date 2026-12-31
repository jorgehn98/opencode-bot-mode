import { expect, test } from "bun:test"
import { inInbox, stale } from "../../server/automations/inbox"

test("what an automation opens is in the inbox until answered", () => {
  expect(inInbox({ id: "ses_aut_1" })).toBe(true)
  expect(inInbox({ id: "ses_aut_1", metadata: { bots: { replied: true } } })).toBe(false)
  expect(inInbox({ id: "ses_1" })).toBe(false)
})

test("what finished a week ago is archived, unless pinned or at work", () => {
  const day = 24 * 60 * 60 * 1000
  const now = 100 * day
  expect(stale({ busy: false, idle: now - 8 * day }, now)).toBe(true)
  expect(stale({ busy: false, idle: now - 6 * day }, now)).toBe(false)
  expect(stale({ busy: true, idle: now - 8 * day }, now)).toBe(false)
  expect(stale({ busy: false, idle: now - 8 * day, pinned: 1 }, now)).toBe(false)
  expect(stale({ busy: false }, now)).toBe(false)
})
