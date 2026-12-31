// The pieces of a settings page that OpenCode's plugin library does not have, with the measures of its
// Projects pages.
import ui from "@opencode/ui"

/** A name as the title of one of OpenCode's Settings pages. */
export const title = (text: string, extra: object = {}) =>
  ui.text(text, { size: 15, weight: 640, lineHeight: 20, color: "text-strong", ...extra })

export const heading = (text: string, action?: UiNode | null) =>
  ui.row({ w: "full", minH: 24, gap: 16, align: "center" }, [
    ui.text(text, { size: 13, weight: 530, lineHeight: 16, color: "text-strong", grow: 1 }),
    action ?? null,
  ])

export const muted = (text: string) => ui.text(text, { w: "full", size: 13, lineHeight: 20, color: "text-muted", wrap: true })

/** A row of a settings list with its control under the words, as the workspace script of a project. */
export const tall = (key: string, title: string, description: string | undefined, control: UiNode) =>
  ui.col({ key, w: "full", py: 20, gap: 8 }, [
    ui.text(title, { size: 13, weight: 530, lineHeight: 16, color: "text-strong" }),
    description ? muted(description) : null,
    control,
  ])

/** The tabs of a project's Extensions: `ui.tabs` draws a track behind them that those do not have. */
export function pills<T extends string>(view: View, items: Array<[T, string]>, value: T, choose: (id: T) => void) {
  return ui.row(
    { w: "full", gap: 6 },
    items.map(([id, label]) =>
      ui.row(
        {
          key: id,
          h: 24,
          px: 8,
          radius: 6,
          center: true,
          role: "tab",
          label,
          focusable: true,
          fill: id === value ? "surface-press" : undefined,
          hover: id === value ? "surface-press" : "surface-hover",
          onPress: view.Handler(() => choose(id)),
        },
        [ui.text(label, { size: 13, lineHeight: 16, color: id === value ? "text-strong" : "text-muted" })],
      ),
    ),
  )
}

export interface Entry {
  key: string
  label: string
  /** Its tooltip. */
  help?: string
  press: () => unknown
  children: (UiNode | null)[]
}

/**
 * A card of entries that are pressed to go into them, as OpenCode's list of projects: `ui.settingsList`
 * insets its rows by 16, which cuts their highlight. One entry alone fills the card.
 */
export function entries(view: View, key: string, items: Entry[]) {
  const alone = items.length === 1
  return ui.col(
    { key, w: "full", radius: 8, fill: "surface-1", border: "border-weak", borderWidth: 0.5, role: "list" },
    items.map((item, index) =>
      ui.col({ key: item.key, w: "full", pad: alone ? 0 : 4 }, [
        ui.row(
          {
            w: "full",
            h: alone ? 48 : 40,
            px: alone ? 16 : 12,
            gap: 8,
            align: "center",
            radius: alone ? 8 : 4,
            role: "button",
            label: item.label,
            help: item.help,
            focusable: true,
            hover: "surface-2",
            onPress: view.Handler(item.press),
          },
          item.children,
        ),
        index < items.length - 1 ? ui.box({ pin: { left: 16, right: 16, bottom: 0 }, h: 0.5, fill: "border-base" }) : null,
      ]),
    ),
  )
}

/** "Shared with all projects", folded under its count: `ui.collapsible` draws no arrow while closed. */
export const fold = (view: View, key: string, title: string, count: number, open: boolean, toggle: () => void) =>
  ui.row(
    { key, h: 24, gap: 8, align: "center", radius: 4, role: "button", label: title, focusable: true, onPress: view.Handler(toggle) },
    [
      ui.box({ w: 14, h: 14, center: true, rotate: open ? 0 : -90 }, [ui.icon("fill-triangle-down", { size: 14, color: "icon-weak" })]),
      ui.text(title, { size: 13, weight: 530, lineHeight: 16, color: "text-strong" }),
      ui.box({ minW: 16, h: 16, px: 4, radius: 3, center: true, fill: "surface-hover" }, [
        ui.text(String(count), { size: 11, lineHeight: 16, color: "text-muted" }),
      ]),
    ],
  )
