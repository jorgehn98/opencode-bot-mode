// Where a card stands on the board: never stored, but read from its date and its session. Free of the
// interface, so that it can be tested, and so that the server reads a card the way the board does.
import type { Card } from "../../contract/types"
import type { Row } from "../sessions/state"

export const COLUMNS = ["scheduled", "queued", "working", "needs", "done"] as const
export type Column = (typeof COLUMNS)[number]

/** As an automation's, so a card's sessions are in the inbox; a fork of one gets another kind of identifier. */
export const CARD_SESSION = "ses_aut_card"

/** The card a session works on. A fork, /btw's too, copies the mark of the one it comes from. */
export const cardOf = (session: { id: string; metadata?: any }): string | undefined =>
  session.id.startsWith(CARD_SESSION) ? session.metadata?.bots?.card : undefined

/** What the automation that starts a dated card runs. The Automations screen leaves these out. */
export const START_CARD = "await tools.bots.start_card(input.args); return"

/** `card` waits for the card `id`, directly or through others. */
export function waitsOn(card: Card, id: string, cards: Card[]) {
  let next = card.waitsFor
  for (let left = cards.length; next && left > 0; left--) {
    if (next === id) return true
    next = cards.find((other) => other.id === next)?.waitsFor
  }
  return false
}

export function columnOf(card: Card, session: Row | undefined, now: number, bots?: readonly { id: string }[]): Column {
  if (card.done) return "done"
  // Its bot was deleted: the user has to name another.
  if (bots && !bots.some((bot) => bot.id === card.bot)) return "needs"
  // Not started: its date is to come, or it waits for another card.
  if (!card.session) return card.due !== undefined && card.due > now ? "scheduled" : "queued"
  if (session?.asking.length) return "needs"
  // Its bot is waiting for work of its own, such as a subagent, or for another it asked.
  if (card.awaiting && !session?.failed) return "working"
  if (!session) return "needs"
  if (session.busy) return "working"
  // No turn of it has ended yet.
  return session.idle === undefined && !session.failed ? "queued" : "needs"
}
