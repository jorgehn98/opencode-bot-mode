// The inbox: the sessions automations open, until the user writes in one. OpenCode gives its own an
// identifier that starts with `ses_aut_`, and so does this plugin.
export const AUTOMATION_SESSION = "ses_aut_"
/** The sessions errands open. */
export const ERRAND_SESSION = "ses_err"

const WEEK = 7 * 24 * 60 * 60 * 1000

export const inInbox = (session: { id: string; metadata?: any }) =>
  session.id.startsWith(AUTOMATION_SESSION) && session.metadata?.bots?.replied !== true

/** What finished a week ago and nobody took is archived. */
export const stale = (session: { busy: boolean; idle?: number; pinned?: number }, now: number) =>
  !session.busy && session.pinned === undefined && session.idle !== undefined && now - session.idle > WEEK
