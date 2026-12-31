import ui from "@opencode/ui"

export function groupHeader(key: string, name: string, indent = 8) {
  return ui.row({ key, w: "full", h: 28, shrink: false, pl: indent, pr: 4, gap: 4, align: "center", role: "heading", label: name }, [
    ui.text(name, { size: 13, weight: 440, lineHeight: 16, color: "text-faint", truncate: true, grow: 1, shrink: true, minW: 0 }),
  ])
}
