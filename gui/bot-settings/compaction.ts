import ui from "@opencode/ui"

const CHOICES = [40, 50, 60, 70, 80, 90]

export function compactionSelect(view: View, I18n: I18nService, value: number, choose: (value: number) => void) {
  const label = I18n.T("bot.compaction")
  // A value written by hand in the file stays selectable.
  const choices = CHOICES.includes(value) ? CHOICES : [...CHOICES, value].sort((a, b) => a - b)
  return ui.select({
    key: "compaction",
    label,
    value: String(value),
    options: choices.map((choice) => ({ value: String(choice), label: I18n.T("compaction.at", { percent: choice }) })),
    onChange: view.Handler((event) => choose(Number(event.value) || value)),
  })
}
