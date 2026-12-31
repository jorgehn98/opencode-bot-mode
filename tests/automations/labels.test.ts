import { expect, test } from "bun:test"
import { timeSpan, triggerLabel } from "../../gui/automations/labels"

/** The date it is given, in place of the app's wording. */
const I18n = { T: (_key: string, args: { date: string }) => args.date, Date: (ms: number, style: string) => `${style} ${ms}` } as any
const label = (at: string, nextDueAt?: number) => triggerLabel(I18n, { type: "at", at }, nextDueAt)

test("words the date of one that ran once, with a zone or without", () => {
  expect(label("2026-12-29T20:34:47.005Z")).toBe(`dateTime ${Date.UTC(2026, 11, 29, 20, 34, 47, 5)}`)
  expect(label("2026-12-29T20:34+01:00")).toBe(`dateTime ${Date.UTC(2026, 11, 29, 19, 34)}`)
  // Without one, as written on the local clock.
  expect(label("2026-12-29T20:34")).toBe(`dateTime ${new Date(2026, 11, 29, 20, 34).getTime()}`)
  expect(label("2026-12-29T20:34", 5)).toBe("dateTime 5")
  expect(label("someday")).toBe("someday")
})

test("sets apart the time of a schedule and the whole of a date, as OpenCode draws them strong", () => {
  expect(timeSpan("cron", "Todos los días a las 4:00")).toEqual(["Todos los días a las ", "4:00", ""])
  expect(timeSpan("cron", "Every day at 4:00 PM (UTC)")).toEqual(["Every day at ", "4:00 PM", " (UTC)"])
  expect(timeSpan("cron", "0 */2 * * *")).toEqual(["0 */2 * * *", "", ""])
  expect(timeSpan("at", "Una vez, 13 ene 2027, 10:00")).toEqual(["", "Una vez, 13 ene 2027, 10:00", ""])
  expect(timeSpan("every", "Cada 90 s")).toEqual(["Cada 90 s", "", ""])
})
