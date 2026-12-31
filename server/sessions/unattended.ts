// Work nobody is in front of: what a card or an automation opened, with the errands and subagents that come
// out of it, until the user writes there. Nothing in it waits for an answer.
import { ERRAND_SESSION, inInbox } from "../automations/inbox"
import type { finder } from "./report"

export const UNATTENDED =
  "You are working with nobody present: there is nobody to ask and nobody to approve a permission. Decide what is reasonable yourself. If you cannot go on without the user, write what you need and end your turn."

export const DENIED =
  "Nobody is present to approve this, so it is denied. Do it another way, or write what you need and end your turn."

/**
 * Whether a session is one of these itself. An errand of unattended work carries its own mark, which counts
 * on the errand alone: the user's fork of it, or their /btw, copies it.
 */
export function alone(session: { id: string; metadata?: any }) {
  const marks = session.metadata?.bots
  return inInbox(session) || (session.id.startsWith(ERRAND_SESSION) && marks?.unattended === true && marks.replied !== true)
}

/** A subagent is as attended as whoever started it. */
export async function unattended(find: ReturnType<typeof finder>, sessionID: string): Promise<boolean> {
  const session = await find(sessionID)
  if (!session) return false
  if (alone(session)) return true
  return !!session.parentID && unattended(find, session.parentID)
}
