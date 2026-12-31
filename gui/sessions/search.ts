// The search of Bots mode: OpenCode's session search, over the bots' sessions alone. Its looks and its
// texts are OpenCode's; titles and bot names are what it matches.
import ui from "@opencode/ui"
import type { BotSummary } from "../../contract/types"
import type { Bots } from "../bots/client"
import { tile } from "../bots/tile"
import { titled } from "../titled"
import type { Row } from "./state"
import type { SessionStore } from "./store"

/** How many sessions show before anything is typed. */
const RECENT = 10
/** How many of each group answer to something typed. */
const MATCHES = 50

/** As matched: whatever the case and the accents. */
const fold = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()

/** Whether a session answers to what is typed, by its title or its bot's name. */
export const answers = (typed: string, title: string, bot: string) => {
  const words = fold(typed.trim())
  return fold(title).includes(words) || fold(bot).includes(words)
}

type Item = { heading: string } | { row: Row; bot: BotSummary; archived: boolean }

export function createSearch(ctx: WindowContext, parts: { bots: Bots; sessions: SessionStore }) {
  const { bots, sessions } = parts
  const Dialog = ctx.GetService("Dialog")
  const I18n = ctx.GetService("I18n")
  const System = ctx.GetService("System")
  const Tabs = ctx.GetService("Tabs")
  const changed = ctx.CreateSignal()
  const query = ctx.CreateEditor()
  let archived: Row[] = []
  let items: Item[] = []
  /** The highlighted session, and its place among `items`: the list may change under it. */
  let litId: string | undefined
  let lit = 0
  /** When an arrow last moved it. */
  let keyed = 0
  let attempt = 0

  function find() {
    const words = query.Text().trim()
    const section = (heading: string, rows: Row[], old: boolean): Item[] => {
      const found = rows
        .flatMap((row) => {
          const bot = bots.list()?.find((bot) => bot.id === row.bot && !bot.broken)
          if (!bot) return []
          const title = row.title || I18n.T("session.untitled")
          return answers(words, title, bot.name)
            ? [{ row: { ...row, title }, bot, archived: old }]
            : []
        })
        .sort((a, b) => b.row.updated - a.row.updated)
      return found.length ? [{ heading: I18n.T(heading) }, ...found.slice(0, words ? MATCHES : RECENT)] : []
    }
    // As OpenCode's: the archived ones only answer to something typed.
    items = words
      ? [
          ...section("home.sessions.search.sessions", sessions.all(), false),
          ...section("sidebar.inbox.section.archived", archived, true),
        ]
      : section("palette.group.recentSessions", sessions.all(), false)
  }

  /** The next session up or down, around the ends and past the headings. */
  function move(step: 1 | -1) {
    if (!items.length) return
    let next = lit
    do next = (next + step + items.length) % items.length
    while ("heading" in items[next]!)
    keyed = System.Now()
    light(next)
  }

  function light(index: number) {
    const item = items[index]!
    if ("heading" in item) return
    lit = index
    litId = item.row.id
    changed.Fire()
  }

  function pick(item: Item | undefined) {
    if (!item || "heading" in item) return
    Dialog.Close()
    Tabs.Open({ sessionId: item.row.id })
  }

  /** How long ago, as OpenCode writes it. */
  function ago(then: number) {
    const seconds = Math.floor((System.Now() - then) / 1000)
    if (seconds < 60) return I18n.T("common.time.justNow")
    const short = (unit: string, count: number) => I18n.T(`common.time.${unit}Ago.short`, { count })
    if (seconds < 3600) return short("minutes", Math.floor(seconds / 60))
    if (seconds < 86400) return short("hours", Math.floor(seconds / 3600))
    if (seconds < 7 * 86400) return short("days", Math.floor(seconds / 86400))
    const sameYear = new Date(then).getFullYear() === new Date(System.Now()).getFullYear()
    return I18n.Date(then, sameYear ? "monthDay" : "monthDayYear")
  }

  function line(view: View, item: Item, index: number) {
    if ("heading" in item)
      return ui.row({ w: "full", h: 30, shrink: false, px: 14, pt: 10, pb: 2, align: "center" }, [
        ui.text(item.heading, { size: 12, weight: 440, lineHeight: 18, color: "text-faint" }),
      ])
    const { row, bot, archived: old } = item
    return ui.row({ key: row.id, w: "full", h: 32, shrink: false, px: 6 }, [
      ui.row(
        {
          w: "full",
          h: 32,
          pl: 8,
          pr: 6,
          gap: 8,
          radius: 6,
          align: "center",
          fill: index === lit ? "surface-hover" : undefined,
          role: "listitem",
          label: `${row.title} · ${bot.name}`,
          selected: index === lit,
          onPress: view.Handler(() => pick(item)),
          onHover: view.Handler((event) => {
            // The arrows scroll rows under a resting pointer, which is not the user pointing at them.
            if (event.entered && lit !== index && System.Now() - keyed > 200) light(index)
          }),
        },
        [
          tile(bot, bots.project(bot.directory)),
          ui.row({ grow: 1, shrink: true, minW: 0, gap: 6, align: "center", opacity: old ? 0.7 : 1 }, [
            ui.text(row.title, { size: 13, weight: 440, lineHeight: 16, color: "text-base", truncate: true, shrink: true, minW: 0 }),
            ui.text(bot.name, { size: 13, weight: 440, lineHeight: 16, color: "text-faint", truncate: true, shrink: true, minW: 0 }),
          ]),
          ui.text(ago(row.updated), { size: 11, weight: 440, lineHeight: 16, color: "text-muted" }),
        ],
      ),
    ])
  }

  const list = (view: View, label: string, version: string) =>
    ui.virtualList({
      grow: 1,
      shrink: true,
      minH: 0,
      gap: 2,
      count: items.length,
      estimatedRowHeight: 32,
      version,
      role: "list",
      label,
      // The first one shows with its heading.
      scrollToIndex: lit === 1 ? 0 : lit,
      renderRow: (index) => line(view, items[index]!, index),
    })

  query.Changed.Connect(() => {
    litId = undefined
    changed.Fire()
  })
  query.KeyPressed.Connect((key) => move(key === "ArrowUp" ? -1 : 1))

  titled(ctx, () => ctx.AddDialog({
    id: "search",
    title: I18n.T("command.session.search"),
    size: "large",
    render: (view) => {
      const version = [changed, sessions.changed, bots.changed].map((signal) => signal.Version()).join(":")
      return view.Memo("search", version, () => {
        find()
        // The first one, past its heading, when the highlighted one is not listed.
        lit = Math.max(1, items.findIndex((item) => "row" in item && item.row.id === litId))
        const shown = items[lit]
        litId = shown && "row" in shown ? shown.row.id : undefined
        const placeholder = I18n.T("home.sessions.search.placeholder")
        return ui.col({ w: "full", h: "full" }, [
          ui.row({ w: "full", h: 40, shrink: false, pl: 12, pr: 12, gap: 6, align: "center" }, [
            ui.icon("magnifying-glass", { size: 16, color: "icon-weak" }),
            ui.field({
              editor: query,
              placeholder,
              label: placeholder,
              variant: "bare",
              grow: 1,
              keys: ["ArrowUp", "ArrowDown"],
              onSubmit: view.Handler(() => pick(items[lit])),
            }),
          ]),
          ui.divider({ color: "border-base" }),
          items.length
            ? list(view, placeholder, version)
            : ui.col({ w: "full", h: 120, center: true }, [
                ui.text(I18n.T("palette.empty"), { size: 13, lineHeight: 16, color: "text-muted" }),
              ]),
        ])
      })
    },
  }))

  async function open() {
    const current = ++attempt
    query.SetText("")
    archived = []
    litId = undefined
    changed.Fire()
    Dialog.Open("search")
    // As the plugin's other dialogs: opened again, the field does not always take the keyboard by itself.
    task.defer(() => query.Focus())
    const answers = await Promise.all(
      (bots.list() ?? []).filter((bot) => !bot.broken).map((bot) => bots.call("sessions", { archived: bot.id })),
    )
    if (current !== attempt) return
    archived = answers.flatMap((answer) => (answer.ok ? answer.value.sessions.map((s) => ({ ...s, asking: [] })) : []))
    changed.Fire()
  }

  return open
}
