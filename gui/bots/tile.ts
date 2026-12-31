// A bot's icon, the one of its OpenCode project: the image if it has one, or else its letter on its colour.
import ui from "@opencode/ui"
import type { BotSummary } from "../../contract/types"
import type { Project } from "./client"

const COLORS = ["blue", "green", "orange", "purple", "cyan", "pink"] as const
/** OpenCode's "Edit project" also saves these two names. */
const SAME: Record<string, string> = { mint: "cyan", lime: "green" }

/** The colour a bot starts with. */
export const colorOf = (id: string) => COLORS[[...id].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % COLORS.length]!

export function tile(bot: BotSummary, project?: Project, size = 16) {
  const radius = size / 4
  if (bot.broken)
    return ui.row({ w: size, h: size, center: true }, [ui.box({ w: 7, h: 7, radius: 3.5, fill: "status-danger" })])
  const image = project?.icon?.override
  if (image) return ui.image({ src: image, w: size, h: size, radius, fit: "cover" })
  const color = project?.icon?.color ?? colorOf(bot.id)
  // There is no `avatar-gray`: OpenCode draws that one as a neutral tile.
  const gray = color === "gray"
  return ui.box({ w: size, h: size, radius, fill: gray ? "surface-2" : (`avatar-${SAME[color] ?? color}` as SemanticToken), center: true }, [
    ui.text([...bot.name][0]!.toUpperCase(), { size: size * 0.625, weight: 530, lineHeight: size * 0.75, color: gray ? "text-muted" : "avatar-text" }),
  ])
}
