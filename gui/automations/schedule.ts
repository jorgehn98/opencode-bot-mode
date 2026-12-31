// The schedule as OpenCode's own form asks for it: once, every so often, some days at a time, or a cron.
// Free of the interface, so that it can be tested.
export type Trigger =
  | { type: "at"; at: string; tz?: string }
  | { type: "every"; every: string; tz?: string }
  | { type: "cron"; cron: string; tz?: string }
  | { type: "event"; server: string; event: string }

export const KINDS = ["once", "interval", "daily", "cron"] as const
export const UNITS = ["second", "minute", "hour", "day"] as const
const SECONDS: Record<string, number> = { second: 1, minute: 60, hour: 3600, day: 86400, week: 604800 }

export interface Schedule {
  kind: (typeof KINDS)[number]
  /** "2026-10-27 09:00", on the server's clock. */
  once: string
  every: string
  unit: (typeof UNITS)[number]
  /** Sunday first, as cron counts them. */
  days: boolean[]
  time: string
  cron: string
}

export const emptySchedule = (): Schedule => ({
  kind: "daily",
  once: "",
  every: "1",
  unit: "hour",
  days: Array(7).fill(true),
  time: "09:00",
  cron: "0 9 * * *",
})

/** `minute hour * * weekdays` with one minute and one hour, the crons "daily" can show. */
export function parseDaily(cron: string) {
  const match = /^(\d{1,2}) (\d{1,2}) \* \* (\*|[0-7](?:[-,][0-7])*)$/.exec(cron.trim())
  if (!match) return
  const [, minute, hour, weekdays] = match
  const days = Array<boolean>(7).fill(weekdays === "*")
  for (const part of weekdays === "*" ? [] : weekdays!.split(",")) {
    const [from, to = from] = part.split("-").map(Number)
    for (let day = from!; day <= to!; day++) days[day % 7] = true
  }
  return { days, time: `${hour!.padStart(2, "0")}:${minute!.padStart(2, "0")}` }
}

/** A time with its offset is an instant; without one, it is read in the trigger's zone. */
const INSTANT = /(Z|[+-]\d\d:?\d\d)$/

/** The fields of an automation's trigger. */
export function scheduleOf(trigger: Trigger): Schedule {
  const schedule = emptySchedule()
  if (trigger.type === "at") {
    // A relative time is kept as an instant: shown on this clock.
    const local = INSTANT.test(trigger.at) ? new Date(trigger.at) : undefined
    const two = (n: number) => String(n).padStart(2, "0")
    schedule.kind = "once"
    schedule.once = local
      ? `${local.getFullYear()}-${two(local.getMonth() + 1)}-${two(local.getDate())} ${two(local.getHours())}:${two(local.getMinutes())}`
      : trigger.at.replace("T", " ").slice(0, 16)
  }
  if (trigger.type === "every") {
    // As OpenCode's editor: a count of the largest unit that divides it, weeks in days.
    const [count, word = ""] = trigger.every.split(" ")
    const total = Number(count) * SECONDS[word.replace(/s$/, "")]!
    const unit = [...UNITS].reverse().find((known) => total % SECONDS[known]! === 0)
    schedule.kind = "interval"
    if (unit) Object.assign(schedule, { every: String(total / SECONDS[unit]!), unit })
  }
  if (trigger.type === "cron") {
    const daily = parseDaily(trigger.cron)
    schedule.cron = trigger.cron
    schedule.kind = daily ? "daily" : "cron"
    Object.assign(schedule, daily)
  }
  return schedule
}

/** The trigger the fields describe, or nothing while one is missing. */
export function triggerOf({ kind, once, every, unit, days, time, cron }: Schedule): Trigger | undefined {
  if (kind === "once") {
    const at = /^\s*(\d{4})-(\d\d)-(\d\d)[ T](\d\d):(\d\d)\s*$/.exec(once)
    if (!at) return
    const [year, month, day, hour, minute] = at.slice(1).map(Number) as [number, number, number, number, number]
    // A date the calendar has not is as one half typed.
    if (month < 1 || month > 12 || day < 1 || day > new Date(year, month, 0).getDate() || hour > 23 || minute > 59) return
    return { type: "at", at: `${at[1]}-${at[2]}-${at[3]}T${at[4]}:${at[5]}` }
  }
  if (kind === "interval") {
    const count = Number(every)
    return Number.isInteger(count) && count > 0 ? { type: "every", every: `${count} ${unit}${count === 1 ? "" : "s"}` } : undefined
  }
  if (kind === "cron") return cron.trim() ? { type: "cron", cron: cron.trim() } : undefined
  const at = /^\s*([01]?\d|2[0-3]):([0-5]\d)\s*$/.exec(time)
  const chosen = days.flatMap((on, day) => (on ? [day] : []))
  if (!at || !chosen.length) return
  return { type: "cron", cron: `${Number(at[2])} ${Number(at[1])} * * ${chosen.length === 7 ? "*" : chosen.join(",")}` }
}

/** What to send of an edited schedule, with the zone it had; nothing when it did not change. */
export function changedTrigger(old: Trigger, next: Trigger): Trigger | undefined {
  // One already past, sent again, would be refused.
  if (JSON.stringify(next) === JSON.stringify(triggerOf(scheduleOf(old)))) return
  // An instant was shown on this clock, so what was typed over it is of this clock too.
  if (old.type === "at" && next.type === "at" && INSTANT.test(old.at)) next = { ...next, at: new Date(next.at).toISOString() }
  return "tz" in old && old.tz && next.type !== "event" ? { ...next, tz: old.tz } : next
}
