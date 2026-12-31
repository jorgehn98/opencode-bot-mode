// What exists, for the window: what bots can be given, which is what is in their folder, and whatever is
// assigned and no longer there.
import type { Library, ToolKind, Tools } from "../../contract/types"
import type { Bots } from "../bots/client"

export interface Item {
  kind: ToolKind
  /** What a bot's settings name it by: a skill's folder, a connector's name, a plugin's folder or package. */
  ref: string
  name: string
  /** It is assigned and no longer there. */
  missing?: boolean
}

export const KINDS: ToolKind[] = ["skills", "connectors", "plugins"]

const fileName = (path: string) => path.split(/[/\\]/).at(-1)!
/** A plugin in the bots' folder goes by its name there; a package, as it is written. */
const pluginName = (ref: string) => (/^(\/|[A-Za-z]:)/.test(ref) ? fileName(ref).replace(/\.[jt]s$/, "") : ref)
const NAMES: Record<ToolKind, (ref: string) => string> = { skills: fileName, connectors: (ref) => ref, plugins: pluginName }

export function createLibrary(ctx: WindowContext, bots: Bots) {
  const Server = ctx.GetService("Server")
  const changed = ctx.CreateSignal()
  let data: Library | undefined
  let items: Item[] = []
  let attempt = 0
  /** The status of each connector right now, as the bots' folder sees it. */
  let statuses = new Map<string, string>()
  let asked = 0
  /** Asked for once: from then on it is read with every change. */
  let wanted = false

  async function readStatuses() {
    const current = ++asked
    const response = await bots.request("GET", "/api/mcp", undefined, bots.root())
    if (current !== asked || !response.ok) return
    statuses = new Map(response.json.data.map((server: any) => [server.name, server.status?.status]))
    changed.Fire()
  }

  async function load() {
    wanted = true
    // Without the bots listed yet, the change that lists them reads it.
    if (!bots.root()) return
    const current = ++attempt
    const answer = await bots.call("library", {})
    if (current !== attempt) return
    if (!answer.ok) return bots.explain(answer.error)
    // Not awaited: the list does not wait for them.
    task.spawn(readStatuses)
    data = answer.value
    items = KINDS.flatMap((kind) => data![kind].map((ref): Item => ({ kind, ref, name: NAMES[kind](ref) })))
    const assigned: Tools[] = [data.common, ...Object.values(data.groups), ...Object.values(data.bots)]
    for (const tools of assigned)
      for (const kind of KINDS)
        for (const ref of tools[kind] ?? [])
          if (!items.some((item) => item.kind === kind && item.ref === ref))
            items.push({ kind, ref, name: NAMES[kind](ref), missing: true })
    items.sort((a, b) => a.name.localeCompare(b.name))
    changed.Fire()
  }

  bots.changed.Connect(() => wanted && task.spawn(load))
  // A server connects, fails or recovers on its own, after the list was read.
  Server.OnEvent("mcp.status.changed").Connect(() => wanted && bots.root() && task.spawn(readStatuses))

  return {
    changed,
    load,
    data: () => data,
    items: () => items,
    status: (ref: string) => statuses.get(ref),
    item: (kind: ToolKind, ref: string) => items.find((item) => item.kind === kind && item.ref === ref),
  }
}

export type LibraryStore = ReturnType<typeof createLibrary>
