// The two tabs of a bot's page and of a group's, as a project's: General and Extensions.
import ui from "@opencode/ui"
import type { MenuRow } from "../native"

type Tab = "general" | "extensions"

const TABS: Array<[Tab, string, IconName]> = [
  ["general", "settings.general.section.general", "folder"],
  ["extensions", "settings.tab.extensions", "extensions"],
]

/** `leave` runs before another tab shows, and `top` after. */
export function createTabs(ctx: WindowContext, leave: () => void, top: () => void) {
  const I18n = ctx.GetService("I18n")
  const changed = ctx.CreateSignal()
  let tab: Tab = "general"

  function select(next: Tab) {
    leave()
    tab = next
    changed.Fire()
    top()
  }

  return {
    changed,
    current: () => tab,
    /** A page is entered on its General. */
    reset() {
      tab = "general"
    },
    /** In place of Settings' own menu. */
    menu: (): MenuRow[] => TABS.map(([id, words, icon]) => ({ label: I18n.T(words), icon, on: tab === id, press: () => select(id) })),
    /** Inside the page, where OpenCode's menu cannot be covered. */
    bar: (view: View) =>
      ui.tabs({
        key: "tabs",
        variant: "underline",
        value: tab,
        items: TABS.map(([id, words]) => ({ id, label: I18n.T(words) })),
        onChange: view.Handler((event) => select(event.value === "extensions" ? "extensions" : "general")),
      }),
  }
}

export type Tabs = ReturnType<typeof createTabs>
