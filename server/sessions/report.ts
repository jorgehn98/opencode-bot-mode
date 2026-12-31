// What the plugin writes into a session: the result of work someone there asked for, and what only the
// model reads of a message. Identifiers follow from what they stand for, so that repeating duplicates nothing.
import { createHash } from "node:crypto"

export const derive = (prefix: string, ...seed: string[]) =>
  prefix + createHash("sha256").update(seed.join("\n")).digest("hex").slice(0, 23)

export const finder = (ctx: any) => (sessionID: string) =>
  ctx.session.get({ sessionID }).catch((error: any) => {
    if (String(error?._tag).includes("NotFound")) return undefined
    throw error
  })

export function reporter(ctx: any) {
  const find = finder(ctx)
  /** Puts `text` in the chat that asked for it, which wakes it; an archived or deleted one gets nothing. */
  return async (to: string, message: { id: string; text: string; description: string }) => {
    const requester = await find(to)
    if (requester && !requester.time.archived) await ctx.session.synthetic({ ...message, sessionID: to })
  }
}

/** Adds to what a model reads of a message what the chat does not show, as OpenCode does for other sessions. */
export function addNotes(messages: any[]) {
  for (const message of messages) {
    const note = message.role === "user" ? message.metadata?.note : undefined
    if (note && !message.content.some((part: any) => part.text === note)) message.content.unshift({ type: "text", text: note })
  }
}
