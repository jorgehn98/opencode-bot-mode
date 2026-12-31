// What the lists know about each bot session, kept up to date from OpenCode's events. Free of the
// interface, so that it can be tested.
import type { SessionSummary } from "../../contract/types"

/** As the server lists it, with the permissions and questions waiting for an answer. */
export type Row = SessionSummary & { asking: string[] }

export type Dot = "needs" | "working" | "failed" | "unseen"

export function ordered(rows: Row[]) {
  const rank = (row: Row) => (row.pinned !== undefined ? 0 : 1)
  return [...rows].sort((a, b) => rank(a) - rank(b) || (a.pinned ?? 0) - (b.pinned ?? 0) || b.updated - a.updated)
}

/** As OpenCode's Home groups them: the pinned apart, in their order, and the rest by day, the newest first. */
export function byDay(rows: Row[], now: number, limit = Infinity) {
  const day = (ms: number) => {
    const date = new Date(ms)
    return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`
  }
  const today = day(now)
  // A day of the calendar, which is not always 24 hours.
  const yesterday = day(new Date(now).setDate(new Date(now).getDate() - 1))
  const rest = ordered(rows.filter((row) => row.pinned === undefined)).slice(0, limit)
  return {
    pinned: ordered(rows.filter((row) => row.pinned !== undefined)),
    today: rest.filter((row) => day(row.updated) === today),
    yesterday: rest.filter((row) => day(row.updated) === yesterday),
    older: rest.filter((row) => ![today, yesterday].includes(day(row.updated))),
  }
}

/** The one mark that stands for these sessions. */
export function dot(rows: Row[]): Dot | undefined {
  if (rows.some((row) => row.asking.length > 0)) return "needs"
  if (rows.some((row) => row.busy)) return "working"
  if (rows.some((row) => row.failed && row.unseen)) return "failed"
  if (rows.some((row) => row.unseen || row.unread)) return "unseen"
  return undefined
}

/** OpenCode's order: what matters most first. */
const STATES: Dot[] = ["needs", "working", "failed", "unseen"]

/**
 * The mark of a folded bot: the states of its chats, the two that matter most when they differ. Pinned ones
 * are not under it and carry their own.
 */
export function botDot(rows: Row[]) {
  const states = new Set(rows.filter((row) => row.pinned === undefined).flatMap((row) => dot([row]) ?? []))
  return STATES.filter((state) => states.has(state)).slice(0, 2)
}

/** Takes one of OpenCode's events. `true` when something shown changed. */
export function apply(rows: Map<string, Row>, type: string, data: any, now: number) {
  const row = rows.get(data?.form?.sessionID ?? data?.sessionID)
  if (!row) return false
  const settle = (failed: boolean, unseen: boolean) => {
    Object.assign(row, { busy: false, failed, unseen, idle: data.eventCreated ?? now, asking: [] })
    return true
  }
  switch (type) {
    case "session.execution.started":
      Object.assign(row, { busy: true, failed: false, unseen: false, updated: now })
      return true
    case "session.execution.succeeded":
      return settle(false, true)
    case "session.execution.failed":
      return settle(true, true)
    case "session.execution.interrupted":
      return settle(false, false)
    case "session.viewed":
      if (!row.unseen || data.idle < (row.idle ?? 0)) return false
      row.unseen = false
      return true
    case "permission.asked":
    case "form.created":
      row.asking = [...row.asking, data.form?.id ?? data.id]
      return true
    case "permission.replied":
    case "form.replied":
    case "form.cancelled":
      // Loaded from OpenCode's list, a question is only known as something waiting.
      row.asking = row.asking.filter((id) => id !== (data.requestID ?? data.id) && !id.startsWith("waiting-"))
      return true
    // The mark and the pin travel with the session, so every window hears of them.
    case "session.metadata.updated":
      Object.assign(row, { pinned: data.metadata.bots?.pinned ?? undefined, unread: data.metadata.bots?.unread === true })
      if (data.metadata.bots?.replied) delete row.inbox
      return true
    case "session.renamed":
      row.title = data.title
      return true
    case "session.archived":
    case "session.deleted":
    case "session.moved":
      rows.delete(row.id)
      return true
    default:
      return false
  }
}

/** The pinned identifiers with `dragged` before or after `target`; nothing when one of them is not pinned. */
export function moved(pinned: string[], dragged: string, target: string, after: boolean) {
  if (dragged === target || !pinned.includes(dragged) || !pinned.includes(target)) return
  const rest = pinned.filter((id) => id !== dragged)
  rest.splice(rest.indexOf(target) + (after ? 1 : 0), 0, dragged)
  return rest
}
