// The board: five columns of cards. It takes the whole width where Home is.
import ui from "@opencode/ui"
import type { Card } from "../../contract/types"
import type { Bots } from "../bots/client"
import type { Fields } from "../bots/fields"
import { tile } from "../bots/tile"
import type { Mode } from "../mode/mode"
import type { Page, Section } from "../mode/section"
import { mark } from "../sessions/rows"
import { dot } from "../sessions/state"
import type { SessionStore } from "../sessions/store"
import { columnOf, COLUMNS, type Column } from "./column"
import { createCardDialogs, startsWhen } from "./dialogs"

export function createKanban(
  ctx: WindowContext,
  parts: { bots: Bots; fields: Fields; sessions: SessionStore; section: Section; mode: Mode },
): Page {
  const { bots, sessions, section, mode } = parts
  const I18n = ctx.GetService("I18n")
  const Server = ctx.GetService("Server")
  const System = ctx.GetService("System")
  const changed = ctx.CreateSignal()
  let cards: Card[] | undefined
  let attempt = 0

  async function load() {
    // Nothing is asked for a screen that is not in sight.
    if (!mode.isBots() || section.current() !== "kanban") return
    const current = ++attempt
    const answer = await bots.call("cards", {})
    if (current !== attempt) return
    if (!answer.ok) return bots.explain(answer.error)
    cards = answer.value.cards
    changed.Fire()
  }
  const reload = () => task.spawn(load)
  const dialogs = createCardDialogs(ctx, parts, { get: () => cards ?? [], changed, reload })

  section.changed.Connect(reload)
  mode.changed.Connect(reload)
  Server.OnEvent("rpc.bot-mode.cards").Connect(reload)
  // Whether a card's bot is waiting for another is only told by asking again when a turn ends.
  Server.OnEvent("session.execution.").Connect(reload)

  const sessionOf = (card: Card) => (card.session ? sessions.get(card.session) : undefined)

  function cardView(view: View, card: Card, column: Column) {
    const bot = bots.list()?.find((other) => other.id === card.bot)
    const session = sessionOf(card)
    const small = (text: string) => ui.text(text, { size: 11, lineHeight: 14, color: "text-faint", truncate: true, shrink: true, minW: 0 })
    const starts = startsWhen(I18n, card, cards ?? [])
    return ui.frame(
      {
        key: card.id,
        direction: "col",
        shrink: false,
        w: "full",
        pad: 8,
        gap: 6,
        radius: 6,
        fill: "surface-1",
        hover: "surface-hover",
        role: "button",
        label: card.title,
        focusable: true,
        onPress: view.Handler(() => dialogs.open(card)),
      },
      [
        ui.text(card.title, { size: 13, lineHeight: 18, color: "text-chrome", wrap: true }),
        ui.row({ w: "full", gap: 6, align: "center" }, [
          bot ? tile(bot, bots.project(bot.directory)) : null,
          ui.row({ grow: 1, shrink: true, minW: 0 }, [small(bot?.name ?? card.bot)]),
          column === "working" || column === "needs" ? mark(column === "needs" ? "needs" : (session && dot([session])) || "working") : null,
        ]),
        starts ? small(starts) : null,
      ],
    )
  }

  return {
    version: () => [changed, bots.changed, sessions.changed].map((source) => source.Version()).join(":"),
    render(view) {
      const now = System.Now()
      const placed = (cards ?? []).map((card) => ({ card, column: columnOf(card, sessionOf(card), now, bots.list()) }))
      return [
        null,
        ui.col({ w: "full", gap: 12 }, [
          ui.row({ key: "title", w: "full", h: 28, shrink: false, pl: 8, gap: 8, align: "center" }, [
            ui.text(I18n.T("kanban.title"), { role: "heading", size: 13, weight: 530, lineHeight: 16, color: "text-chrome", grow: 1 }),
            ui.button({ text: I18n.T("kanban.new"), icon: "plus", variant: "ghost-muted", onPress: view.Handler(dialogs.create) }),
          ]),
          ui.row(
            { key: "board", w: "full", gap: 8, align: "start" },
            COLUMNS.map((column) => {
              const own = placed.filter((each) => each.column === column)
              // The newest finished first.
              if (column === "done") own.sort((a, b) => b.card.done! - a.card.done!)
              const name = I18n.T(`kanban.column.${column}`)
              return ui.col({ key: column, w: 0, grow: 1, shrink: true, minW: 0, gap: 6, role: "group", label: name }, [
                ui.row({ key: "heading", w: "full", h: 28, shrink: false, px: 8, gap: 6, align: "center" }, [
                  ui.text(name, { size: 12, weight: 530, lineHeight: 16, color: "text-muted", truncate: true, shrink: true, minW: 0 }),
                  ui.text(String(own.length), { size: 11, lineHeight: 14, color: "text-faint" }),
                ]),
                ...own.map((each) => cardView(view, each.card, column)),
              ])
            }),
          ),
        ]),
      ]
    },
  }
}
