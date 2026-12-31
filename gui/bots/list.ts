// The sidebar in Bots mode: OpenCode's own actions, then the bots with their sessions.
import ui from "@opencode/ui"
import type { BotSummary } from "../../contract/types"
import type { Mode } from "../mode/mode"
import type { Section } from "../mode/section"
import type { Layout } from "../native"
import type { SessionActions } from "../sessions/actions"
import { createPinned } from "../sessions/pinned"
import { botMark, listRow, mark } from "../sessions/rows"
import { grouped } from "../groups/grouped"
import { groupHeader } from "../groups/header"
import { dot, type Row } from "../sessions/state"
import type { SessionStore } from "../sessions/store"
import type { Bots } from "./client"
import type { BotMenu } from "./menu"
import { tile } from "./tile"

export function addList(
  ctx: WindowContext,
  parts: {
    bots: Bots
    mode: Mode
    place: Layout
    sessions: SessionStore
    actions: SessionActions
    menu: BotMenu
    section: Section
    search(): void
  },
) {
  const { bots, mode, place, sessions, actions, section } = parts
  const I18n = ctx.GetService("I18n")
  const Toast = ctx.GetService("Toast")
  const App = ctx.GetService("App")
  const Sessions = ctx.GetService("Sessions")
  const Tabs = ctx.GetService("Tabs")
  const Drafts = ctx.GetService("Layout")
  const changed = ctx.CreateSignal()
  const pinned = createPinned(ctx, parts)
  // Unfolded until folded, as OpenCode's projects, and remembered as theirs.
  const folded = ctx.GetService("Store").Value<string[]>("folded", [])
  Sessions.RoutedChanged.Connect(() => changed.Fire())
  App.RouteChanged.Connect(() => changed.Fire())
  section.changed.Connect(() => changed.Fire())

  const action = (view: View, key: string, label: string, icon: IconName, selected: boolean, run: () => void, end?: UiNode | null) =>
    listRow({
      key,
      label,
      selected,
      end: [end ?? null],
      color: "text-faint",
      lead: ui.icon(icon, { size: 16, color: selected ? "text-chrome" : "text-faint", hoverGroupColor: "text-chrome" }),
      onPress: view.Handler(run),
    })

  function sessionRow(view: View, row: Row, routed: string | undefined) {
    return listRow({
      key: row.id,
      label: row.title || I18n.T("session.untitled"),
      indent: 32,
      selected: row.id === routed,
      end: [mark(dot([row]))],
      onPress: view.Handler(() => void Tabs.Open({ sessionId: row.id })),
      onMenu: view.Handler(async (event) => await actions.menu(row, event.x!, event.y!)),
    })
  }

  /** A folded bot's mark, which the pointer and the keyboard swap for the +, as on OpenCode's projects. */
  function newSession(view: View, bot: BotSummary, state: UiNode | null | undefined, selected: boolean) {
    const words = I18n.T("command.session.new")
    return ui.box({ w: 20, h: 20 }, [
      state ? ui.box({ pin: { left: 2, top: 2 } }, [state]) : null,
      // Over the mark, which the row's translucent highlight would let through: the sidebar's own colour first.
      ui.row({ pin: { left: 0, top: 0 }, w: 20, h: 20, radius: 4, fill: state ? "bg-weak" : undefined, revealOnHover: true }, [
        ui.row({ w: 20, h: 20, radius: 4, fill: state ? (selected ? "surface-press" : "surface-hover") : undefined }, [
          // OpenCode's measures: `ui.iconButton` has no 20 square.
          ui.frame(
            {
              w: 20,
              h: 20,
              radius: 4,
              direction: "row",
              center: true,
              hover: "surface-hover",
              press: "surface-press",
              role: "button",
              label: `${words}: ${bot.name}`,
              help: words,
              focusable: true,
              onPress: view.Handler(() => Drafts.NewDraft(bot.directory)),
            },
            [ui.icon("plus", { size: 14, color: "icon-weak" })],
          ),
        ]),
      ]),
    ])
  }

  function botRows(view: View, bot: BotSummary, routed: string | undefined, directory: string | undefined) {
    const rows = sessions.of(bot.id)
    const open = !folded.Get().includes(bot.id)
    // Unfolded, each chat says its own.
    const state = open ? undefined : botMark(I18n, rows)
    const name = bot.broken ? I18n.T("bot.broken", { name: bot.name }) : bot.name
    // Not when the chat in front has a row of its own, under the bot or among the pinned.
    const selected = bot.directory === directory && !rows.some((row) => row.id === routed && (open || row.pinned !== undefined))
    // A pinned one is above, among the pinned.
    const own = rows.filter((row) => row.pinned === undefined)
    const head = listRow({
      key: bot.id,
      count: open ? undefined : own.length,
      label: bot.name,
      lead: tile(bot, bots.project(bot.directory)),
      color: bot.broken ? "text-faint" : "text-muted",
      selected,
      endPad: 4,
      name: [name, state?.words, bot.broken ? undefined : I18n.T(`rune.navigation.section.${open ? "collapse" : "expand"}`)]
        .filter(Boolean)
        .join(", "),
      end: [
        bot.broken ? (state?.mark ?? null) : newSession(view, bot, state?.mark, selected),
      ],
      onPress: view.Handler(() => {
        if (bot.broken) return Toast.Error(I18n.T("error.broken"), bot.directory)
        folded.Set(open ? [...folded.Get(), bot.id] : folded.Get().filter((id) => id !== bot.id))
        changed.Fire()
      }),
      onMenu: view.Handler(async (event) => {
        if (bot.id !== "general" || !bot.broken) await parts.menu(bot, { x: event.x!, y: event.y! })
      }),
    })
    if (!open || !own.length) return [head]
    // OpenCode's line beside a project's sessions, under the middle of its icon.
    const rail = ui.box({ pin: { left: 15.5, top: 1, bottom: 8 }, w: 1, fill: "border-weak" })
    return [
      head,
      ui.col({ key: `${bot.id}-rows`, w: "full", shrink: false, gap: 3 }, [rail, ...own.map((row) => sessionRow(view, row, routed))]),
    ]
  }

  function content(view: View) {
    const route = App.Route()
    const routed = Sessions.Routed()
    const directory = routed?.directory ?? (route.kind === "draft" ? route.directory : undefined)
    const shown = (bots.list() ?? [])
    const usable = shown.filter((bot) => !bot.broken)
    // The pinned go above the bots: drawn before they are known, the bots' rows would move under the pointer.
    const listed = sessions.loaded()
      ? [
        ...pinned.section(view, routed?.id),
        // As far from what is above as the pinned are.
        ui.box({ key: "gap", h: 12, shrink: false }),
        ...grouped(shown, bots.groups()).flatMap((section) => [
          section.name || (bots.list() ?? []).some((bot) => bot.group) ? groupHeader(`group-${section.id}`, section.name ?? I18n.T("group.none")) : null,
          ...section.bots.flatMap((bot) => botRows(view, bot, routed?.id, directory)),
        ]),
      ]
      : []
    return place.sidebar(view, [
      action(view, "new-session", I18n.T("command.session.new"), "new-session", route.kind === "draft", () => {
        const bot = usable[0]
        if (bot) Drafts.NewDraft(bot.directory)
      }),
      action(view, "home", I18n.T("home.title"), "sessions-stack", route.kind === "home" && section.current() === "home", () =>
        section.open("home"),
      ),
      action(view, "search", I18n.T("command.session.search"), "magnifying-glass", false, parts.search),
      action(view, "automations", I18n.T("automations.title"), "clock", section.current() === "automations", () => section.open("automations")),
      action(view, "kanban", I18n.T("kanban.title"), "kanban", section.current() === "kanban", () => section.open("kanban")),
      action(view, "inbox", I18n.T("settings.general.row.interfaceMode.inbox"), "inbox", section.current() === "inbox", () => section.open("inbox"),
        // Only what waits for the user: work under way is not shown there.
        mark(dot(sessions.inbox().filter((row) => !row.busy || row.asking.length > 0)))),
      ...listed,
      bots.failed()
        ? ui.col({ key: "failed", w: "full", px: 8, py: 8, gap: 8 }, [
            ui.text(I18n.T("error.unavailable"), { size: 13, lineHeight: 18, color: "text-muted", role: "alert" }),
            ui.button({
              text: I18n.T("common.retry"),
              size: "small",
              variant: "neutral",
              onPress: view.Handler(bots.reload),
            }),
          ])
        : null,
    ])
  }

  ctx.AddSlot({
    id: "bots",
    at: "sidebar.section",
    // First in the slot: the section goes back over OpenCode's actions, which another plugin's would push it off.
    order: -1000,
    render: (view) => {
      if (!mode.isBots()) return null
      const version = [mode.changed, bots.changed, sessions.changed, changed, pinned.changed, place.changed]
        .map((signal) => signal.Version())
        .join(":")
      return view.Memo("bots", version, () => content(view))
    },
  })
}
