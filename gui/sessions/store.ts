// Every bot session this window knows: asked once, then followed through OpenCode's events, so that
// nothing is asked while the lists are idle or a model is writing.
import type { SessionSummary } from "../../contract/types"
import type { Bots } from "../bots/client"
import { apply, moved, ordered, type Row } from "./state"

const toRow = (session: SessionSummary): Row => ({ ...session, asking: [] })
export function createSessions(ctx: WindowContext, bots: Bots) {
  const Server = ctx.GetService("Server")
  const Sessions = ctx.GetService("Sessions")
  const System = ctx.GetService("System")
  const Toast = ctx.GetService("Toast")
  const I18n = ctx.GetService("I18n")
  const changed = ctx.CreateSignal()
  const rows = new Map<string, Row>()
  /** Whether OpenCode has answered about the sessions, well or not. */
  let loaded = false
  let attempt = 0
  /** What arrives while the list is read, to be applied again over the answer. */
  let during: Array<() => void> | undefined
  const take = (work: () => void) => {
    during?.push(work)
    work()
  }

  async function load() {
    const current = ++attempt
    during = []
    const answer = await bots.call("sessions", {})
    if (current !== attempt) return
    const since = during
    during = undefined
    if (!answer.ok) {
      loaded = true
      return changed.Fire()
    }
    loaded = true
    const before = new Map(rows)
    rows.clear()
    for (const session of answer.value.sessions) {
      const row = toRow(session)
      // Questions asked before this window looked are only known to OpenCode's own list.
      const status = Sessions.Get(row.id)?.status
      const waiting = status === "waiting-permission" || status === "waiting-question"
      row.asking = before.get(row.id)?.asking ?? (waiting ? [status!] : [])
      rows.set(row.id, row)
    }
    for (const work of since) work()
    changed.Fire()
  }

  const fresh = (id: string, bot: string, title: string): Row => ({
    id,
    bot,
    title,
    updated: System.Now(),
    busy: false,
    failed: false,
    unseen: false,
    unread: false,
    asking: [],
    ...(id.startsWith("ses_aut_") ? { inbox: true } : {}),
  })

  const onEvent = (event: ServerEvent) => {
    const data = event.data as any
    if (event.type === "session.created") {
      const bot = bots.at(data.location?.directory)
      if (!bot || data.parentID || rows.has(data.sessionID)) return
      rows.set(data.sessionID, fresh(data.sessionID, bot.id, data.title ?? ""))
      changed.Fire()
    } else if (event.type === "session.unarchived" || event.type === "session.forked") task.spawn(load)
    else {
      if (apply(rows, event.type, data, System.Now())) changed.Fire()
      // One moved to another bot's folder is listed again, under it.
      if (event.type === "session.moved" && bots.at(data.location?.directory)) task.spawn(load)
    }
  }
  for (const kind of ["session.", "permission.", "form."])
    Server.OnEvent(kind).Connect((event) => take(() => onEvent(event)))
  bots.changed.Connect(() => task.spawn(load))
  // What was waiting for an answer may have had it meanwhile: OpenCode's own list says, on reload.
  Server.Connected.Connect((connected) => connected || rows.clear())

  /** Keeps a mark in the session's own data, which OpenCode replaces whole. */
  async function mark(row: Row, change: { pinned?: number | null; unread?: boolean; replied?: boolean }) {
    const path = `/api/session/${Server.EncodeUri(row.id)}`
    const current = await bots.request("GET", path)
    const metadata = current.ok ? (current.json.data.metadata ?? {}) : undefined
    const saved =
      metadata &&
      (await bots.request("PATCH", path, { metadata: { ...metadata, bots: { ...metadata.bots, bot: row.bot, ...change } } })).ok
    if (!saved) Toast.Error(I18n.T("error.action"))
  }

  /** What is listed under a bot. */
  const of = (bot: string) => ordered([...rows.values()].filter((row) => row.bot === bot && !row.inbox))

  /** What automations opened and nobody has answered, the newest first. */
  const inbox = () =>
    [...rows.values()]
      .filter((row) => row.inbox && bots.list()?.some((bot) => bot.id === row.bot))
      .sort((a, b) => b.updated - a.updated)

  /** Every bot's pinned sessions, in the one order they share. */
  const pinned = () =>
    ordered([...rows.values()].filter((row) => row.pinned !== undefined && bots.list()?.some((bot) => bot.id === row.bot)))

  /** A pinned session dropped before or after another takes its place in the order. */
  async function reorder(target: Row, dragged: string, after: boolean) {
    const order = moved(pinned().map((row) => row.id), dragged, target.id, after)
    const changes = (order ?? []).map((id, place) => [rows.get(id)!, place + 1] as const).filter(([row, place]) => row.pinned !== place)
    // Shown at once, so that no row goes back while each mark is saved.
    for (const [row, place] of changes) row.pinned = place
    changed.Fire()
    for (const [row, place] of changes) await mark(row, { pinned: place })
  }

  // Opening a session reads it, whatever it was marked as.
  Sessions.RoutedChanged.Connect((session) => {
    const row = session && rows.get(session.id)
    if (row?.unread) task.spawn(mark, row, { unread: false })
  })

  return {
    changed,
    mark,
    loaded: () => loaded,
    /** Every session not archived. */
    all: () => [...rows.values()],
    of,
    get: (id: string) => rows.get(id),
    inbox,
    pinned,
    reorder,
  }
}

export type SessionStore = ReturnType<typeof createSessions>
