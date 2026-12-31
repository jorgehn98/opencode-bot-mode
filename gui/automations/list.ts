// The left column, as OpenCode's: title, search, and the automations by status. The active ones go by bot.
import ui from "@opencode/ui"
import type { BotSummary, GroupSummary } from "../../contract/types"
import type { Project } from "../bots/client"
import { tile } from "../bots/tile"
import { grouped } from "../groups/grouped"
import { BLEED } from "../native"
import { opensSession, type Automation } from "./api"
import { triggerLabel } from "./labels"
import { past, quieter, rule } from "./parts"

export const failing = (item: Automation) => item.lastOutcome === "failed" && item.status !== "done"

export const glyph = (item: Automation): IconName =>
  item.action.type === "shell" ? "terminal" : item.action.type === "prompt" || opensSession(item.action) ? "speech-bubble" : "code-slash"

/** The active ones under their group and bot, as the sidebar, the soonest first. */
export function byBot(items: Automation[], bots: BotSummary[], groups: GroupSummary[], botOf: (item: Automation) => BotSummary) {
  const soonest = (a: Automation, b: Automation) => (a.nextDueAt ?? Number.MAX_VALUE) - (b.nextDueAt ?? Number.MAX_VALUE)
  return grouped(bots, groups)
    .map((group) => ({
      ...group,
      bots: group.bots
        .map((bot) => ({ bot, own: items.filter((item) => item.status === "active" && botOf(item).id === bot.id).sort(soonest) }))
        .filter((each) => each.own.length),
    }))
    .filter((group) => group.bots.length)
}

export interface ListProps {
  width: number
  /** Its color out to the panel's edge. */
  past: (UiNode | null)[]
  /** Over the detail instead of beside it, so it reaches both edges of the panel. */
  stacked: boolean
  title: UiNode
  search: Editor
  filter: UiNode | null
  active: ReturnType<typeof byBot>
  paused: Automation[]
  done: Automation[]
  doneOpen: boolean
  none: boolean
  selected?: Automation
  botOf(item: Automation): BotSummary
  project(bot: BotSummary): Project | undefined
  select(item: Automation): void
  toggleDone(): void
}

export function listColumn(view: View, ctx: WindowContext, props: ListProps) {
  const I18n = ctx.GetService("I18n")
  const { selected, botOf, stacked } = props
  const fill = quieter(ctx.GetService("Theme"))
  const edges = stacked ? "both" : "left"

  const words = (text: string, color: Color = "text-muted") => ui.text(text, { size: 12, weight: 500, lineHeight: 16, color, truncate: true, shrink: true, minW: 0 })
  const count = (of: number) => ui.text(String(of), { size: 11, lineHeight: 14, color: "text-faint" })
  const heading = (key: string, name: string, children: (UiNode | null)[]) => [
    ui.row({ key, w: "full", h: 32, shrink: false, px: 16, gap: 6, align: "center", role: "heading", label: name }, children),
    rule(`under-${key}`, edges),
  ]

  /** `named`: not under its bot, so the second line says which it is. */
  function row(item: Automation, named: boolean) {
    const chosen = item === selected
    const when = triggerLabel(I18n, item.trigger, item.nextDueAt)
    const live = item.status === "active" && item.trigger.type === "event"
    const dot = !item.running && (failing(item) || live)
    const note = item.running ? "automations.status.running" : failing(item) ? "automations.note.failed" : live ? "automations.note.live" : undefined
    return [
      ui.frame(
        {
          key: item.id,
          direction: "row",
          shrink: false,
          w: "full",
          px: 16,
          py: 11,
          gap: 8,
          align: "start",
          fill: chosen ? "surface-3" : undefined,
          hover: chosen ? "surface-3" : "surface-1",
          role: "button",
          label: note ? `${item.name}, ${I18n.T(note)}` : item.name,
          focusable: true,
          onPress: view.Handler(() => props.select(item)),
        },
        [
          chosen ? past("left", "surface-3") : null,
          chosen && stacked ? past("right", "surface-3") : null,
          ui.box({ w: 16, h: 16 }, [
            item.running ? ui.loader({ size: 14 }) : ui.icon(glyph(item), { size: 16, color: chosen ? "icon-base" : "icon-weak" }),
            dot ? ui.box({ pin: { right: -2, top: -1 }, w: 6, h: 6, radius: 3, fill: failing(item) ? "status-danger" : "status-success" }) : null,
          ]),
          ui.col({ grow: 1, shrink: true, minW: 0, gap: 4 }, [
            ui.text(item.name, { size: 13, weight: 440, lineHeight: 16, color: chosen ? "text-chrome" : "text-muted", truncate: true }),
            ui.text(named ? `${botOf(item).name} · ${when}` : when, { size: 11, weight: 440, lineHeight: 14, color: chosen ? "text-muted" : "text-faint", truncate: true }),
          ]),
        ],
      ),
      rule(`under-${item.id}`, edges),
    ]
  }

  const groupsShown = props.active.some((group) => group.name)
  const paused = I18n.T("automations.status.paused")
  const done = I18n.T("automations.status.done")

  return ui.col({ w: props.width, h: "full", shrink: false, fill }, [
    ...props.past,
    stacked ? past("right", fill) : null,
    ui.row({ key: "title", w: "full", h: 64, shrink: false, pl: 16, pr: 10, gap: 8, align: "center" }, [props.title]),
    rule("under-title", edges),
    ui.col({ key: "search", w: "full", shrink: false, px: 10, py: 7 }, [
      ui.row({ w: "full", h: 28, pl: 6, gap: 7, align: "center", radius: 6, fill: props.search.Text() ? "surface-hover" : undefined, hover: "surface-hover" }, [
        ui.icon("magnifying-glass", { size: 16, color: "icon-weak" }),
        ui.field({ editor: props.search, variant: "bare", label: I18n.T("automations.search"), placeholder: I18n.T("automations.search"), clearable: props.search.Text() !== "", grow: 1, shrink: true, minW: 0 }),
      ]),
    ]),
    rule("under-search", edges),
    props.filter ? ui.row({ key: "filter", w: "full", h: 32, shrink: false, px: 8, align: "center" }, [props.filter]) : null,
    props.filter ? rule("under-filter", edges) : null,
    // As wide as the column and what is left of it, or the lines that go on would be cut.
    ui.col({ key: "rows", w: props.width + (stacked ? 2 : 1) * BLEED, ml: -BLEED, pl: BLEED, pr: stacked ? BLEED : 0, grow: 1, shrink: true, minH: 0, scrollY: true }, [
      ...props.active.flatMap((group) => [
        ...(groupsShown ? heading(`group-${group.id}`, group.name ?? I18n.T("group.none"), [words(group.name ?? I18n.T("group.none"))]) : []),
        ...group.bots.flatMap(({ bot, own }) => [
          ...heading(`bot-${bot.id}`, bot.name, [tile(bot, props.project(bot)), words(bot.name), count(own.length)]),
          ...own.flatMap((item) => row(item, false)),
        ]),
      ]),
      ...(props.paused.length ? [...heading("paused", paused, [words(paused), count(props.paused.length)]), ...props.paused.flatMap((item) => row(item, true))] : []),
      props.done.length
        ? ui.frame(
            { key: "done", direction: "row", w: "full", h: 32, shrink: false, px: 16, gap: 6, align: "center", role: "button", label: `${done}, ${props.done.length}`, focusable: true, onPress: view.Handler(props.toggleDone) },
            [
              words(done),
              count(props.done.length),
              ui.frame({ w: 14, h: 14, rotate: props.doneOpen ? 0 : -90 }, [ui.icon("fill-triangle-down", { size: 14, color: "icon-weak" })]),
            ],
          )
        : null,
      props.done.length ? rule("under-done", edges) : null,
      ...(props.doneOpen ? props.done.flatMap((item) => row(item, true)) : []),
      props.none
        ? ui.col({ key: "none", w: "full", px: 16, py: 24, center: true }, [
            ui.text(I18n.T("automations.empty.filtered"), { size: 13, lineHeight: 20, color: "text-faint", textAlign: "center", wrap: true }),
          ])
        : null,
    ]),
  ])
}
