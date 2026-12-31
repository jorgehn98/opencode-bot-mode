import { expect, test } from "bun:test"
import { changedTrigger, emptySchedule, scheduleOf, triggerOf } from "../../gui/automations/schedule"

test("the form writes OpenCode's triggers", () => {
  const form = emptySchedule()
  expect(triggerOf({ ...form, days: [false, true, true, true, true, true, false], time: "9:30" })).toEqual({ type: "cron", cron: "30 9 * * 1,2,3,4,5" })
  expect(triggerOf({ ...form, kind: "interval", every: "30", unit: "minute" })).toEqual({ type: "every", every: "30 minutes" })
  expect(triggerOf({ ...form, kind: "once", once: "2027-01-02 08:00" })).toEqual({ type: "at", at: "2027-01-02T08:00" })
  expect(triggerOf({ ...form, kind: "once", once: "mañana" })).toBeUndefined()
  expect(triggerOf({ ...form, days: Array(7).fill(false) })).toBeUndefined()
})

test("and reads them back to be edited", () => {
  expect(scheduleOf({ type: "cron", cron: "5 18 * * 1-3,0" })).toMatchObject({ kind: "daily", time: "18:05", days: [true, true, true, true, false, false, false] })
  expect(scheduleOf({ type: "cron", cron: "*/5 * * * *" })).toMatchObject({ kind: "cron", cron: "*/5 * * * *" })
  expect(scheduleOf({ type: "every", every: "2 days" })).toMatchObject({ kind: "interval", every: "2", unit: "day" })
  expect(scheduleOf({ type: "at", at: "2027-01-02T08:00" })).toMatchObject({ kind: "once", once: "2027-01-02 08:00" })
})

test("a date the calendar has not is not one", () => {
  for (const once of ["2026-13-01 10:00", "2027-02-29 10:00", "2027-01-02 24:00"])
    expect(triggerOf({ ...emptySchedule(), kind: "once", once })).toBeUndefined()
})

test("editing keeps seconds as seconds, weeks as days and the zone", () => {
  expect(scheduleOf({ type: "every", every: "90 seconds" })).toMatchObject({ every: "90", unit: "second" })
  expect(scheduleOf({ type: "every", every: "1 week" })).toMatchObject({ every: "7", unit: "day" })
  const old = { type: "cron", cron: "0 9 * * *", tz: "Asia/Tokyo" } as const
  expect(changedTrigger(old, { type: "cron", cron: "0 9 * * *" })).toBeUndefined()
  expect(changedTrigger(old, { type: "cron", cron: "0 10 * * *" })).toEqual({ type: "cron", cron: "0 10 * * *", tz: "Asia/Tokyo" })
})

test("an edited time means what the form showed, with the zone it had", () => {
  const edit = (at: string) => {
    const old = { type: "at", at, tz: "America/New_York" } as const
    const form = scheduleOf(old)
    return changedTrigger(old, triggerOf({ ...form, once: `${form.once.slice(0, -2)}30` })!)
  }
  // An instant shows on this clock, and goes back as one.
  const instant = new Date("2027-01-02T08:00:00Z")
  instant.setMinutes(30)
  expect(edit("2027-01-02T08:00:00Z")).toEqual({ type: "at", at: instant.toISOString(), tz: "America/New_York" })
  // A time without an offset is the zone's, and stays the zone's.
  expect(edit("2027-01-02T08:00")).toEqual({ type: "at", at: "2027-01-02T08:30", tz: "America/New_York" })
})
