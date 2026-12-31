// The MCP servers, plugins and skills of a bot, of a group or of every bot, as a project's Extensions.
// A switch counts at once.
import ui from "@opencode/ui"
import type { ToolKind } from "../../contract/types"
import type { Bots } from "../bots/client"
import { received } from "../library/effective"
import type { LibraryStore } from "../library/store"
import { shortPath } from "./folder"
import { fold, muted, pills } from "./layout"

export type Holder = { kind: "bot"; id: string; group?: string } | { kind: "group"; id: string } | { kind: "common" }

const TABS: Array<[ToolKind, string]> = [
  ["connectors", "settings.extensions.tab.mcps"],
  ["plugins", "settings.extensions.tab.plugins"],
  ["skills", "settings.extensions.tab.skills"],
]

type Shown = { ref: string; on?: boolean }

const PLACE: Record<ToolKind, string> = { connectors: "opencode.json", plugins: "plugins", skills: "skills" }

export function createExtensions(ctx: WindowContext, bots: Bots, library: LibraryStore) {
  const I18n = ctx.GetService("I18n")
  const changed = ctx.CreateSignal()
  let tab: ToolKind = "connectors"
  /** The section unfolded by hand; all start folded, however one gets to them. */
  const open = new Set<string>()

  /** The server works out what it means: two switches pressed in a row must not undo each other. */
  async function change(holder: Holder, kind: ToolKind, ref: string, on: boolean) {
    const to = holder.kind === "bot" ? { bots: [holder.id] } : holder.kind === "group" ? { groups: [holder.id] } : { common: true }
    const answer = await bots.call("assign", { item: { kind, ref }, [on ? "add" : "remove"]: to })
    if (!answer.ok) bots.explain(answer.error)
  }

  /** An MCP server's dot, as in OpenCode's Extensions: a ring when disabled. */
  function statusDot(status: string | undefined) {
    const color = status === "connected" ? "status-success" : status === "failed" ? "status-danger" : status === "needs_auth" ? "status-warning" : "icon-weaker"
    return ui.box({ w: 6, h: 6, radius: 3, ...(status === "disabled" ? { border: color, borderWidth: 1 } : { fill: color }) })
  }

  /** `on`: its switch; without one, it cannot be turned off here. */
  function card(view: View, holder: Holder, kind: ToolKind, key: string, items: Shown[]) {
    return ui.settingsList(
      { key, catalog: true },
      items.map(({ ref, on }) => {
        const known = library.item(kind, ref)
        const name = known?.name ?? ref
        return ui.row({ key: ref, w: "full", h: 56, gap: 8, align: "center" }, [
          kind === "connectors"
            ? statusDot(library.status(ref))
            : ui.icon(kind === "plugins" ? "cube" : "post-skill", { size: 16, color: "icon-weak" }),
          ui.text(name, { size: 13, weight: 530, lineHeight: 16, color: "text-strong", truncate: true, shrink: true, minW: 0 }),
          ui.text(known?.missing ? I18n.T("extensions.missing") : "", { size: 12, lineHeight: 16, color: "status-danger", grow: 1 }),
          on === undefined
            ? null
            : ui.switch({ checked: on, label: name, onChange: view.Handler(async () => await change(holder, kind, ref, !on)) }),
        ])
      }),
    )
  }

  /** A section folded under its title and count. `words` go under its card, or in its place without one. */
  function folded(view: View, holder: Holder, kind: ToolKind, from: string, title: string, items: Shown[], words?: string) {
    const toggle = () => {
      if (!open.delete(from)) open.add(from)
      changed.Fire()
    }
    return ui.col({ key: from, w: "full", gap: 12 }, [
      fold(view, `fold-${from}`, title, items.length, open.has(from), toggle),
      ...(open.has(from)
        ? [
            items.length ? card(view, holder, kind, `shared-${from}`, items) : null,
            words ? muted(words) : items.length ? null : muted(I18n.T(`extensions.none.${kind}`)),
          ]
        : []),
    ])
  }

  function render(view: View, holder: Holder) {
    const data = library.data()
    if (!data) return ui.col({ w: "full", py: 24, center: true }, [ui.loader({ size: 16 })])
    const kind = tab

    let own: Shown[]
    let common: Shown[] = []
    let group: Shown[] = []
    // Those of its working folder, which have no switch.
    const folder: Shown[] =
      holder.kind === "bot" && kind === "skills" ? (data.folder?.[holder.id] ?? []).map((ref) => ({ ref })) : []
    if (holder.kind === "bot") {
      const all = received({
        common: data.common,
        group: data.groups[holder.group ?? ""],
        own: data.bots[holder.id],
        without: data.without[holder.id],
      })[kind]
      const at = (level: string) => all.filter((item) => item.from === level).map((item) => ({ ref: item.id, on: !item.removed }))
      ;[own, common, group] = [at("bot"), at("common"), at("group")]
    } else {
      const assigned = holder.kind === "common" ? data.common : data.groups[holder.id]
      if (holder.kind === "group") common = (data.common[kind] ?? []).map((ref) => ({ ref }))
      // What every bot has shows there alone; the group keeps it for when they no longer do.
      own = (assigned?.[kind] ?? []).filter((ref) => !common.some((item) => item.ref === ref)).map((ref) => ({ ref, on: true }))
    }
    const used = new Set([...own, ...common, ...group].map((item) => item.ref))
    // One of the working folder takes the place of another with its name: it shows there alone.
    const here = (items: Shown[]) =>
      items.filter(({ ref }) => !folder.some((skill) => skill.ref === (library.item(kind, ref)?.name ?? ref)))
    const available = library
      .items()
      .filter((item) => item.kind === kind && !item.missing && !used.has(item.ref))
      .map((item) => ({ ref: item.ref, on: false }))

    return ui.col({ key: "extensions", w: "full", gap: 16 }, [
      pills(
        view,
        TABS.map(([id, label]) => [id, I18n.T(label)]),
        kind,
        (id) => {
          tab = id
          open.clear()
          changed.Fire()
        },
      ),
      // "Habilidades" is feminine where the other two are not.
      folded(view, holder, kind, "own", I18n.T(`extensions.here.${holder.kind}${kind === "skills" ? ".skills" : ""}`), here(own)),
      folder.length ? folded(view, holder, kind, "workdir", I18n.T("bot.workdir"), folder) : null,
      holder.kind === "common" ? null : folded(view, holder, kind, "common", I18n.T("extensions.shared.common"), here(common)),
      holder.kind === "bot" && data.groups[holder.group ?? ""]
        ? folded(view, holder, kind, "group", I18n.T("extensions.shared.group"), here(group))
        : null,
      folded(
        view,
        holder,
        kind,
        "available",
        I18n.T("extensions.available"),
        here(available),
        // Where more of them are added.
        I18n.T(`extensions.add.${kind}`, { path: shortPath(`${bots.root()}/${PLACE[kind]}`, bots.home()) }),
      ),
    ])
  }

  /** Folds them all, for whoever arrives. Told after, since a page may find out as it is drawn. */
  function enter() {
    if (!open.size) return
    open.clear()
    task.defer(() => changed.Fire())
  }

  return { changed, enter, render }
}

export type Extensions = ReturnType<typeof createExtensions>
