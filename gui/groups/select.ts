import ui from "@opencode/ui"
import type { Bots } from "../bots/client"

/** A bot's group, or none. A group that is gone shows as none. */
export function groupSelect(
  view: View,
  I18n: I18nService,
  bots: Bots,
  value: string | undefined,
  choose: (group: string | undefined) => void,
) {
  const known = bots.groups().some((group) => group.id === value)
  return ui.select({
    key: "group",
    label: I18n.T("bot.group"),
    value: known ? value! : "-",
    options: [
      { value: "-", label: I18n.T("group.none") },
      ...bots.groups().map((group) => ({ value: group.id, label: group.name })),
    ],
    onChange: view.Handler((event) => choose(!event.value || event.value === "-" ? undefined : event.value)),
  })
}
