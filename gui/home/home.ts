// Home in Bots mode, built as Normal's: the bots where the projects are, and on the right the search and the
// sessions by day, of every bot or of the chosen one, or their archived ones.
import ui from "@opencode/ui"
import type { BotSummary } from "../../contract/types"
import type { Bots } from "../bots/client"
import type { BotMenu } from "../bots/menu"
import type { MenuAt } from "../menu"
import { tile } from "../bots/tile"
import type { Mode } from "../mode/mode"
import type { Page, Section, SectionName } from "../mode/section"
import type { Layout } from "../native"
import type { SessionActions } from "../sessions/actions"
import { botMark, listRow, sessionEnd } from "../sessions/rows"
import { answers } from "../sessions/search"
import { grouped } from "../groups/grouped"
import { groupHeader } from "../groups/header"
import { byDay, type Row } from "../sessions/state"
import type { SessionStore } from "../sessions/store"

/** As many sessions as OpenCode's Home lists, besides the pinned. */
const LIMIT = 64

export function addHome(
  ctx: WindowContext,
  parts: {
    bots: Bots
    mode: Mode
    place: Layout
    sessions: SessionStore
    actions: SessionActions
    menu: BotMenu
    section: Section
    pages: Record<Exclude<SectionName, "home">, Page>
    newBot(): void
  },
) {
  const { bots, mode, place, sessions, actions } = parts
  const I18n = ctx.GetService("I18n")
  const Tabs = ctx.GetService("Tabs")
  const App = ctx.GetService("App")
  const Drafts = ctx.GetService("Layout")
  const System = ctx.GetService("System")
  const changed = ctx.CreateSignal()
  const query = ctx.CreateEditor()
  /** The bot whose sessions show; none shows every bot's. */
  let chosen: string | undefined
  /** The bot whose menu is open, and which opening of it: its row stays lit. */
  let menuOf: { bot: string } | undefined
  /** Set while the archived sessions are shown; `undefined` rows while they load. */
  let archived: { rows?: Row[] } | undefined

  const usable = () => (bots.list() ?? []).filter((bot) => !bot.broken)
  const current = () => usable().find((bot) => bot.id === chosen)

  async function loadArchived() {
    const view = archived
    // Nothing is asked for a list that is not in sight.
    if (!view || !mode.isBots() || parts.section.current() !== "home") return
    const bot = current()
    const answered = await Promise.all((bot ? [bot] : usable()).map((each) => bots.call("sessions", { archived: each.id })))
    if (archived !== view) return
    // A bot deleted meanwhile is no failure: it has left the list by the next reading.
    const failed = answered.find((answer) => !answer.ok && answer.error !== "missing")
    if (failed && !failed.ok) return bots.explain(failed.error)
    // Pinned or not, an archived one goes by its day.
    view.rows = answered.flatMap((answer) => (answer.ok ? answer.value.sessions.map((session) => ({ ...session, pinned: undefined, asking: [] })) : []))
    changed.Fire()
  }

  // Archiving, unarchiving and deleting show in the open list.
  const Server = ctx.GetService("Server")
  for (const type of ["session.archived", "session.unarchived", "session.deleted"])
    Server.OnEvent(type).Connect(() => task.spawn(loadArchived))
  // Back in sight, too.
  for (const changes of [bots.changed, mode.changed, parts.section.changed]) changes.Connect(() => task.spawn(loadArchived))
  query.Changed.Connect(() => changed.Fire())

  /** Pressing the chosen one lets it go, as a project of OpenCode's. */
  function choose(bot: BotSummary) {
    chosen = chosen === bot.id ? undefined : bot.id
    archived = undefined
    changed.Fire()
  }

  /** The text of a row of the column, as OpenCode's: quiet, and in full under the pointer. */
  const navText = (text: string, color: "text-muted" | "text-faint" | "text-chrome") =>
    ui.text(text, { size: 13, weight: 440, lineHeight: 24, color, hoverGroupColor: "text-chrome", truncate: true, grow: 1, shrink: true, minW: 0 })

  /** What both kinds of row of the column are pressed by, with OpenCode's measures. */
  const nav = { direction: "row", h: 28, px: 6, gap: 8, align: "center", radius: 6, role: "button", focusable: true, hoverGroup: true } as const

  /** A row of the foot. */
  const footRow = (view: View, key: string, text: string, icon: IconName, run: () => void) =>
    ui.frame({ ...nav, key, w: "full", shrink: false, hover: "surface-1", label: I18n.T(text), onPress: view.Handler(run) }, [
      ui.icon(icon, { size: 16, color: "icon-weak" }),
      navText(I18n.T(text), "text-muted"),
    ])

  const foot = (view: View) =>
    ui.col({ key: "foot", w: "full", pr: 12, pb: 32, gap: 4, shrink: false, role: "list" }, [
      footRow(view, "automations", "automations.title", "clock", () => parts.section.open("automations")),
      footRow(view, "kanban", "kanban.title", "kanban", () => parts.section.open("kanban")),
      footRow(view, "inbox", "settings.general.row.interfaceMode.inbox", "inbox", () => parts.section.open("inbox")),
      footRow(view, "settings", "sidebar.settings", "settings-gear", () => Drafts.OpenSettings()),
      footRow(view, "help", "sidebar.help", "help", () => System.OpenExternal("https://opencode.ai/desktop-feedback")),
    ])

  /** A 28 square icon button, OpenCode's own on its Home. */
  const square = (view: View, label: string, icon: IconName, run: () => void) =>
    ui.frame(
      { w: 28, h: 28, radius: 6, direction: "row", center: true, hover: "surface-hover", press: "surface-press", role: "button", label, help: label, focusable: true, onPress: view.Handler(run) },
      [ui.icon(icon, { size: 16, color: "icon-weak" })],
    )

  function column(view: View, selected: string | undefined) {
    const all = bots.list() ?? []
    const named = all.some((bot) => bot.group)
    return ui.col({ w: "full", h: "full" }, [
      // Where OpenCode's "Projects" is: 108 below the top of the panel.
      ui.box({ key: "top", h: place.homeTop() + 12, shrink: false }),
      ui.row({ key: "bots", w: "full", h: 28, shrink: false, pl: 6, pr: 12, align: "center" }, [
        ui.text(I18n.T("mode.bots"), { role: "heading", size: 13, weight: 530, lineHeight: 24, color: "text-muted", grow: 1 }),
        square(view, I18n.T("settings.add"), "plus", parts.newBot),
      ]),
      ui.box({ key: "gap", h: 16, shrink: false }),
      ui.col({ key: "list", w: "full", pr: 12, gap: 4, shrink: true, minH: 0, scrollY: true, role: "list" },
        grouped(all, bots.groups()).flatMap((section) => [
          section.name || named ? groupHeader(`home-group-${section.id}`, section.name ?? I18n.T("group.none"), 6) : null,
          ...section.bots.map((bot) => botRow(view, bot, selected)),
        ]),
      ),
      ui.box({ key: "foot-gap", h: 32, shrink: false }),
      // In a narrower window OpenCode's own foot, under this, has these.
      place.wide() ? foot(view) : null,
    ])
  }

  /**
   * More options and New session, over the end of the row while the pointer or the keyboard is on it, or
   * its menu is open: in the row's own colour, which fades in over the name.
   */
  function botActions(view: View, bot: BotSummary, surface: "surface-1" | "surface-3", open: boolean, more: () => unknown) {
    const button = (key: string, label: string, icon: IconName, held: boolean, press: () => unknown, menuTrigger?: boolean) =>
      ui.frame(
        { key, w: 20, h: 20, radius: 4, direction: "row", center: true, fill: held ? "surface-press" : undefined, hover: held ? "surface-press" : "surface-hover", press: "surface-press", role: "button", label: `${label}: ${bot.name}`, focusable: true, menuTrigger, onPress: view.Handler(press) },
        [ui.icon(icon, { size: 16, color: held ? "icon-base" : "icon-weak" })],
      )
    return ui.row({ pin: { right: 4, top: 2, bottom: 2 }, w: 52, revealOnHover: !open }, [
      ui.box({ w: 8, h: "full", gradient: ["#00000000", surface], angle: 90 }),
      ui.row({ w: 44, h: "full", gap: 4, align: "center", fill: surface }, [
        button(`home-more-${bot.id}`, I18n.T("common.moreOptions"), "outline-dots", open, more, true),
        button(`home-new-${bot.id}`, I18n.T("command.session.new"), "edit", false, () => Drafts.NewDraft(bot.directory)),
      ]),
    ])
  }

  async function openBotMenu(bot: BotSummary, at: MenuAt) {
    const opened = (menuOf = { bot: bot.id })
    changed.Fire()
    await parts.menu(bot, at, () => {
      // Another one may have been opened meanwhile.
      if (menuOf !== opened) return
      menuOf = undefined
      changed.Fire()
    })
  }

  const botRow = (view: View, bot: BotSummary, selected: string | undefined) => {
    const state = botMark(I18n, sessions.of(bot.id))
    const name = I18n.T("home.bot", { name: bot.name })
    const chosenOne = bot.id === selected
    const open = menuOf?.bot === bot.id
    const surface = chosenOne ? "surface-3" : "surface-1"
    // The press and its actions side by side, so that pressing one of those does not choose the bot.
    return ui.frame(
      {
        key: `home-${bot.id}`,
        direction: "row",
        w: "full",
        h: 28,
        shrink: false,
        radius: 6,
        hoverGroup: true,
        fill: chosenOne || open ? surface : undefined,
        hover: surface,
        onContextMenu: view.Handler(async (event) => {
          // Under the button too, as OpenCode's; a broken bot has none.
          if (!bot.broken) await openBotMenu(bot, { anchor: `home-more-${bot.id}` })
          else if (bot.id !== "general") await openBotMenu(bot, { x: event.x!, y: event.y! })
        }),
      },
      [
        ui.frame(
          {
            ...nav,
            grow: 1,
            shrink: true,
            minW: 0,
            label: state.words ? `${name}, ${state.words}` : name,
            onPress: view.Handler(() => {
              if (!bot.broken) choose(bot)
            }),
          },
          [tile(bot, bots.project(bot.directory)), navText(bot.name, bot.broken ? "text-faint" : chosenOne ? "text-chrome" : "text-muted"), state.mark],
        ),
        bot.broken ? null : botActions(view, bot, surface, open, () => openBotMenu(bot, { anchor: `home-more-${bot.id}` })),
      ],
    )
  }

  /** `bot` of the row, when the list is every bot's. */
  function sessionRow(view: View, row: Row, bot: BotSummary | undefined, old: boolean) {
    const menu = old ? actions.archivedMenu : actions.menu
    return listRow({
      key: `home-${row.id}`,
      label: row.title || I18n.T("session.untitled"),
      height: 40,
      lead: bot ? tile(bot, bots.project(bot.directory)) : null,
      detail: bot?.name,
      end: old
        ? [
            ui.iconButton({
              icon: "archive",
              size: "small",
              variant: "ghost-muted",
              label: I18n.T("sidebar.inbox.unarchive"),
              onPress: view.Handler(async () => await actions.unarchive(row)),
            }),
          ]
        : sessionEnd(row),
      onPress: view.Handler(() => void Tabs.Open({ sessionId: row.id })),
      onMenu: view.Handler(async (event) => await menu(row, event.x!, event.y!)),
    })
  }

  const newSession = () => {
    const bot = current() ?? usable()[0]
    if (bot) Drafts.NewDraft(bot.directory)
  }

  /** To 52 under the search field, as OpenCode's; the list's own padding counts. */
  const emptyTop = () => (place.narrow() ? 48 : 40)

  /** What OpenCode's Home shows without sessions, its button included. */
  const empty = (view: View) =>
    ui.col({ key: "empty", w: "full", pl: 36, pr: 24, pt: emptyTop(), gap: 16, align: "center" }, [
      ui.text(I18n.T("home.sessions.empty"), { size: 13, weight: 530, lineHeight: 16, color: "text-base" }),
      ui.text(I18n.T("home.sessions.empty.description"), { size: 13, lineHeight: 20, color: "text-muted" }),
      ui.button({ text: I18n.T("command.session.new"), icon: "new-session", variant: "neutral", onPress: view.Handler(newSession) }),
    ])

  const note = (text: string) =>
    ui.col({ key: "empty", w: "full", pl: 36, pr: 24, pt: emptyTop(), align: "center" }, [ui.text(text, { size: 13, weight: 530, lineHeight: 16, color: "text-base" })])

  /** The sessions under their days, the first title where OpenCode's first one is. */
  function days(view: View, rows: Row[], bot: BotSummary | undefined, old: boolean) {
    const typed = query.Text().trim()
    const known = new Map(usable().map((each) => [each.id, each]))
    const shown = rows.filter((row) => {
      const of = known.get(row.bot)
      return !!of && (!typed || answers(typed, row.title || I18n.T("session.untitled"), of.name))
    })
    const { pinned, today, yesterday, older } = byDay(shown, System.Now(), bot ? Infinity : LIMIT)
    const groups = (
      [
        ["sidebar.recent.pinned", pinned],
        ["home.sessions.group.today", today],
        ["home.sessions.group.yesterday", yesterday],
        [today.length || yesterday.length ? "home.sessions.group.older" : "sidebar.project.recentSessions", older],
      ] as const
    ).filter(([, group]) => group.length)
    if (!groups.length)
      return [
        old ? heading("title", I18n.T("sidebar.inbox.section.archived")) : null,
        typed ? note(I18n.T("home.sessions.search.noResults", { query: typed })) : old ? note(I18n.T("home.archived.empty")) : empty(view),
      ]
    return groups.flatMap(([key, group], at) => [
      // Stays at the top while its sessions scroll under it.
      heading(key, old && !at ? I18n.T("home.archived.title", { name: I18n.T(key) }) : I18n.T(key)),
      ui.box({ key: `${key}-gap`, h: place.narrow() ? 8 : 16, shrink: false }),
      ui.col({ key: `${key}-rows`, w: "full", shrink: false, gap: 1, role: "list" }, group.map((row) => sessionRow(view, row, bot ? undefined : known.get(row.bot), old))),
      at < groups.length - 1 ? ui.box({ key: `${key}-end`, h: 24, shrink: false }) : null,
    ])
  }

  const heading = (key: string, text: string) =>
    ui.frame({ key, direction: "row", w: "full", h: 28, shrink: false, pl: 12, align: "center", fill: "bg-base", stickyTop: 0 }, [
      ui.text(text, { role: "heading", size: 13, weight: 440, lineHeight: 24, color: "text-muted" }),
    ])

  function page(view: View, bot: BotSummary | undefined) {
    const narrow = place.narrow()
    const rows = archived ? archived.rows : bot ? sessions.of(bot.id) : sessions.all().filter((row) => !row.inbox)
    const label = bot ? I18n.T("home.sessions.search.placeholder.scoped", { scope: bot.name }) : I18n.T("home.sessions.search.placeholder")
    const top = narrow ? 4 : 12
    return ui.col({ w: "full", h: "full" }, [
      ui.box({ key: "top", h: narrow ? 24 : 48, shrink: false }),
      place.searchBox(view, query, label, I18n.T("common.clear"), 12),
      ui.box({ key: "below", h: narrow ? 4 : 12, shrink: false }),
      ui.box({ key: "list", w: "full", grow: 1, shrink: true, minH: 0 }, [
        ui.col({ w: "full", h: "full", pt: top, pb: 64, scrollY: true }, rows ? days(view, rows, bot, archived !== undefined) : [ui.col({ w: "full", py: 24, center: true }, [ui.loader({ size: 16 })])]),
        // On the first group's line, staying while the list scrolls, as OpenCode's New session.
        ui.row({ pin: { right: 0, top }, h: 28, gap: 8, align: "center" }, [
          ui.iconButton({
            icon: "archive",
            label: I18n.T("navigation.section.archived"),
            help: I18n.T("navigation.section.archived"),
            variant: "ghost-muted",
            pressed: archived !== undefined,
            onPress: view.Handler(async () => {
              archived = archived ? undefined : {}
              changed.Fire()
              await loadArchived()
            }),
          }),
          // Without sessions, the empty state has its own; that of the archive does not.
          archived || rows?.length ? ui.button({ text: I18n.T("command.session.new"), icon: "new-session", variant: "ghost-muted", onPress: view.Handler(newSession) }) : null,
        ]),
      ]),
    ])
  }

  /** The days are told from now: at midnight they are told again. */
  function atMidnight() {
    const now = System.Now()
    task.delay((new Date(now).setHours(24, 0, 0, 0) - now) / 1000, () => (changed.Fire(), atMidnight()))
  }
  atMidnight()

  ctx.AddSlot({
    id: "home",
    at: "home.main",
    render: (view) => {
      if (!mode.isBots()) return null
      const name = parts.section.current()
      if (name !== "home") {
        const shown = parts.pages[name]
        const version = [mode.changed, parts.section.changed, place.changed].map((signal) => signal.Version()).join(":")
        return view.Memo(name, `${version}:${place.over()}:${shown.version()}`, () => {
          const [side, page] = shown.render(view)
          return shown.full ? place.full(view, page, shown.corner?.() ?? "bg-base") : place.home(view, side, page)
        })
      }
      const version = [mode.changed, bots.changed, sessions.changed, changed, query, place.changed, parts.section.changed]
        .map((source) => source.Version())
        .join(":")
      return view.Memo("home", `${version}:${place.over()}`, () => {
        const bot = current()
        return place.home(view, column(view, bot?.id), page(view, bot), place.homeTop())
      })
    },
  })

  const leaveTheirs = (route: RouteInfo) => {
    // OpenCode's own Automations screen, which the foot of its Home opens at some widths: in Bots mode it
    // is the bots' one. It is left before it gets into the history, so going back does not return to it.
    if (route.kind === "automations" && mode.isBots()) task.defer(() => parts.section.open("automations"))
  }
  // Switching to Bots with that screen in front, too.
  mode.changed.Connect(() => leaveTheirs(App.Route()))

  App.RouteChanged.Connect((route) => {
    leaveTheirs(route)
    // Away from Home there is nothing to keep up to date, nor to go on searching.
    if (route.kind === "home") return
    archived = undefined
    if (query.Text()) query.SetText("")
  })
}
