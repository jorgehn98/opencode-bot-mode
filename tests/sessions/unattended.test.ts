import { expect, test } from "bun:test"
import { alone } from "../../server/sessions/unattended"

test("a fork of unattended work has somebody in front, whatever it copies", () => {
  const metadata = { bots: { unattended: true } }
  expect(alone({ id: "ses_err1", metadata })).toBe(true)
  expect(alone({ id: "ses_fork", metadata })).toBe(false)
})
