// What the list and the detail share: OpenCode's lines, and the backgrounds that reach the panel's edges.
import ui from "@opencode/ui"
import { BLEED } from "../native"

/** A background past one side of what holds it, for when the page is narrower than its panel. */
export const past = (side: "left" | "right", fill: Color) =>
  ui.box({ pin: { [side]: -BLEED, top: 0, bottom: 0 }, w: BLEED, fill })

/** The sides on which something reaches the panel's edge. */
export type Edges = "left" | "right" | "both"

/** OpenCode's hairline, which goes on to the panel's edge on the sides named. */
export const rule = (key: string, edges?: Edges) =>
  ui.box({ key, w: "full", h: 0.5, shrink: false, fill: "border-base" }, [
    edges && edges !== "right" ? past("left", "border-base") : null,
    edges && edges !== "left" ? past("right", "border-base") : null,
  ])

/** OpenCode's quieter background, a quarter of the way to the window's; no token gives it. */
export function quieter(Theme: ThemeService) {
  const channels = (color: Color) => [1, 3, 5].map((at) => parseInt(Theme.Resolve(color).slice(at, at + 2), 16))
  const to = channels("bg-weak")
  return ui.hex(`#${channels("bg-base").map((from, i) => Math.round(from + (to[i]! - from) * 0.25).toString(16).padStart(2, "0")).join("")}`)
}
