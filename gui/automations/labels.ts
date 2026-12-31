// How OpenCode words a schedule.
import { parseDaily, type Trigger } from "./schedule"

/** What these need of OpenCode's `I18n`, so that they can be tested. */
interface Words {
  T(key: string, args?: Record<string, any>): string
  Date(ms: number, style: "time" | "dateTime"): string
  RelativeTime(value: number, unit: "second" | "minute" | "hour" | "day"): string
  RelativeDay(days: number): string | null
}

export function triggerLabel(I18n: Words, trigger: Trigger, nextDueAt?: number) {
  if (trigger.type === "event") return I18n.T("automations.trigger.event", { event: trigger.event, server: trigger.server })
  if (trigger.type === "every")
    return I18n.T("automations.trigger.every", { interval: trigger.every.replace(/^1 /, "") })
  if (trigger.type === "at") {
    // A time without a zone reads as the local one, as it was written.
    const at = nextDueAt ?? Date.parse(trigger.at)
    return I18n.T("automations.trigger.at", { date: Number.isNaN(at) ? trigger.at : I18n.Date(at, "dateTime") })
  }
  const minutes = /^\*\/(\d+) \* \* \* \*$/.exec(trigger.cron)
  if (minutes) return I18n.T("automations.trigger.minutes", { count: minutes[1]! })
  const hourly = /^(\d+) \* \* \* \*$/.exec(trigger.cron)
  if (hourly) return I18n.T("automations.trigger.hourly", { minute: hourly[1]!.padStart(2, "0") })
  const daily = parseDaily(trigger.cron)
  if (!daily) return trigger.cron
  const [hour, minute] = daily.time.split(":").map(Number)
  const time = I18n.Date(new Date(2000, 0, 1, hour, minute).getTime(), "time")
  const chosen = daily.days.flatMap((on, day) => (on ? [day] : []))
  const list = chosen.join()
  if (chosen.length === 7) return I18n.T("automations.trigger.daily", { time })
  if (list === "1,2,3,4,5") return I18n.T("automations.trigger.weekdays", { time })
  if (list === "0,6") return I18n.T("automations.trigger.weekends", { time })
  return I18n.T("automations.trigger.days", { days: chosen.map((day) => I18n.T(`day.${day}`)).join(", "), time })
}

/** How far off a time is, in OpenCode's words. */
export function relativeLabel(I18n: Words, at: number, now: number) {
  const minutes = (at - now) / 60_000
  if (Math.abs(minutes) < 1) return I18n.RelativeTime(0, "second")
  if (Math.abs(minutes) < 60) return I18n.RelativeTime(Math.round(minutes), "minute")
  if (Math.abs(minutes) < 24 * 60) return I18n.RelativeTime(Math.round(minutes / 60), "hour")
  const days = Math.round(minutes / (24 * 60))
  return I18n.RelativeDay(days) ?? I18n.RelativeTime(days, "day")
}

/**
 * The part of a trigger's label that OpenCode draws strong, between what is before and after it: all of a
 * date, the time of a schedule, nothing of the rest.
 */
export function timeSpan(type: Trigger["type"], label: string): [before: string, time: string, after: string] {
  if (type === "at") return ["", label, ""]
  const time = type === "cron" ? /\d{1,2}:\d{2}(\s?[ap]m(?![a-z0-9]))?/i.exec(label) : null
  if (!time) return [label, "", ""]
  return [label.slice(0, time.index), time[0], label.slice(time.index + time[0].length)]
}
