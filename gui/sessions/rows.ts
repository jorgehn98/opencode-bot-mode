// The rows the sidebar and Home share, with OpenCode's measures.
import ui from "@opencode/ui"
import { botDot, dot, type Dot, type Row } from "./state"

/** OpenCode's Soft Radar is brighter on dark, and no color token says so. */
export const theme = { dark: () => false }

/** OpenCode's Soft Radar, in two layers: see `gui/icons/radar-inner.svg`. */
function radar() {
  const color = radarColor()
  const layer = (icon: IconName) => ui.box({ pin: { left: 0, top: 0 } }, [ui.icon(icon, { size: 14, color })])
  return ui.box({ w: 14, h: 14 }, [layer("radar-inner"), layer("radar-outer")])
}

const radarColor = () => (theme.dark() ? "icon-base" : "icon-weak")

/** The theme's colour of each state; at work, the radar's. */
const fill = (state: Dot) =>
  state === "needs" ? "status-warning" : state === "failed" ? "status-danger" : state === "working" ? radarColor() : "accent"

/** A session's state, as OpenCode's lists draw it, or two of them on a dot split in halves. */
export function mark(state: Dot | Dot[] | undefined, words?: string) {
  const [first, second] = [state ?? []].flat()
  if (!first) return null
  // Cut round as one: half a dot is too narrow to round its own corners.
  const half = (of: Dot) => ui.box({ w: 3.5, h: 7, fill: fill(of) })
  const shown = second
    ? ui.row({ w: 7, h: 7, radius: 3.5, clip: 3.5 }, [half(first), half(second)])
    : first === "working"
      ? radar()
      : ui.box({ w: 7, h: 7, radius: 3.5, fill: fill(first) })
  return ui.row({ w: 16, h: 16, center: true, help: words }, [shown])
}

/** A folded bot's mark and what it is called, in OpenCode's words. */
export function botMark(I18n: I18nService, rows: Row[]) {
  const states = botDot(rows)
  const words =
    states.length > 1
      ? I18n.T("bot.mixed")
      : states[0] &&
        I18n.T(
          {
            needs: "sidebar.inbox.section.needsAttention",
            working: "sidebar.inbox.status.working",
            failed: "sidebar.inbox.status.failed",
            unseen: "sidebar.recent.group.status.unread",
          }[states[0]],
        )
  return { words, mark: mark(states, words) }
}

const badge = (count: number) =>
  ui.row({ h: 14, minW: 14, px: count > 9 ? 4 : 0, radius: 7, fill: "surface-2", center: true, shrink: false }, [
    ui.text(String(count), { size: 10, weight: 440, lineHeight: 10, color: "text-faint" }),
  ])

interface RowOptions {
  key: string
  label: string
  /** Read out instead of `label`. */
  name?: string
  /** After the label and quieter, as the project on a row of OpenCode's Home. */
  detail?: string
  selected?: boolean
  lead?: UiNode | null
  /** A number in a badge after the label, as on a folded project of OpenCode's. */
  count?: number
  end?: (UiNode | null)[]
  height?: 28 | 40
  indent?: number
  /** Space after what ends the row. */
  endPad?: number
  /** Rows the user navigates to are quieter than the ones that name something. */
  color?: "text-muted" | "text-faint"
  onPress: UiHandler
  onMenu?: UiHandler
  /** For a row that is dragged whole. */
  drag?: {
    onDrag: UiHandler
    /** How far it is from its place, and whether it is the one held. */
    offset: number
    lifted: boolean
  }
}

export function listRow(options: RowOptions) {
  const { selected, height = 28, color = "text-muted" } = options
  const home = height === 40
  const { drag } = options
  const face = {
    w: "full",
    h: height,
    radius: 6,
    fill: selected ? "surface-press" : undefined,
    hover: selected ? "surface-press" : "surface-hover",
    press: "surface-press",
    hoverGroup: true,
    role: "button",
    label: options.name ?? options.label,
    focusable: true,
    onPress: options.onPress,
  } as const
  const layout = {
    pl: options.indent ?? (home ? 12 : 8),
    pr: options.endPad ?? (home ? 12 : 6),
    gap: home ? 6 : 8,
    align: "center",
  } as const
  const { count } = options
  const label = ui.text(options.label, {
    size: 13,
    weight: home ? 530 : 440,
    lineHeight: home ? 24 : 16,
    tracking: -0.04,
    color: selected || home ? "text-chrome" : color,
    hoverGroupColor: "text-chrome",
    // Truncated, a short text that does not grow is drawn no wide: cut off by its box instead.
    ...(count ? { noWrap: true } : { truncate: true, grow: 1, shrink: true, minW: 0 }),
  })
  const content = [
    options.lead ?? null,
    // With a count the label is as wide as its words, and the badge follows it.
    count
      ? ui.row({ grow: 1, shrink: true, minW: 0, gap: 6, align: "center" }, [ui.row({ shrink: true, minW: 0, clip: true }, [label]), badge(count)])
      : options.detail
        ? ui.row({ grow: 1, shrink: true, minW: 0, gap: 6, align: "center" }, [
            ui.text(options.label, { size: 13, weight: 530, lineHeight: 24, tracking: -0.04, color: "text-chrome", truncate: true, shrink: true, minW: 0 }),
            // The title gives way first, as OpenCode's does to the project's name.
            ui.row({ shrink: false, maxW: 200, clip: true }, [ui.text(options.detail, { size: 13, weight: 440, lineHeight: 24, color: "text-muted" })]),
          ])
        : label,
    ...(options.end ?? []),
  ]
  return ui.frame(
    {
      key: options.key,
      direction: "row",
      shrink: false,
      ...face,
      ...layout,
      onContextMenu: options.onMenu,
      // A row that is dragged follows the pointer, over the ones it passes.
      ...(drag ? { onDrag: drag.onDrag, offset: { x: 0, y: drag.offset }, layout: !drag.lifted, raise: drag.lifted } : {}),
    },
    content,
  )
}

/** What ends a session's row on Home: its pin and its mark. */
export function sessionEnd(row: Row) {
  return [
    row.pinned !== undefined
      ? ui.row({ w: 16, h: 24, center: true }, [ui.icon("pin", { size: 14, color: "icon-weak" })])
      : null,
    mark(dot([row])),
  ]
}
