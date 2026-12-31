// The fields shared by the new bot dialog and a bot's settings.
import ui from "@opencode/ui"

export function createFields() {
  const labelled = (label: string, control: UiNode) =>
    ui.col({ w: "full", gap: 6 }, [ui.text(label, { size: 13, weight: 530, lineHeight: 16, color: "text-chrome" }), control])

  return {
    labelled,
    field(label: string, editor: Editor, extra: { onSubmit?: UiHandler; multiline?: boolean; minH?: number; key: string }) {
      return labelled(label, ui.field({ editor, label, w: "full", ...extra }))
    },
    error: (text: string) =>
      text ? ui.text(text, { size: 13, lineHeight: 18, color: "status-danger", role: "alert" }) : null,
  }
}

export type Fields = ReturnType<typeof createFields>
