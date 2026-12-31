// The inbox: what automations and cards opened, filtered by bot or by which of the two. A list of sessions like the rest.
import ui from "@opencode/ui"
import type { Bots } from "../bots/client"
import { CARD_SESSION } from "../kanban/column"
import { tile } from "../bots/tile"
import type { Page } from "../mode/section"
import type { SessionActions } from "../sessions/actions"
import { listRow, sessionEnd } from "../sessions/rows"
import type { SessionStore } from "../sessions/store"

export function createInbox(
  ctx: WindowContext,
  { bots, sessions, actions }: { bots: Bots; sessions: SessionStore; actions: SessionActions },
): Page {
  const I18n = ctx.GetService("I18n")
  const Tabs = ctx.GetService("Tabs")
  const changed = ctx.CreateSignal()
  /** A bot's identifier, or a source; bot identifiers have no colon. */
  let chosen: string | undefined
  const source = (id: string) => (id.startsWith(CARD_SESSION) ? "from:kanban" : "from:automations")

  return {
    version: () => `${changed.Version()}:${sessions.changed.Version()}:${bots.changed.Version()}`,
    render(view) {
      const all = sessions.inbox()
      const rows = chosen ? all.filter((row) => row.bot === chosen || source(row.id) === chosen) : all
      const filter = (id: string | undefined, label: string, lead: UiNode) =>
        listRow({
          key: `inbox-${id ?? "all"}`,
          label,
          name: I18n.T("inbox.filter", { name: label }),
          lead,
          selected: chosen === id,
          onPress: view.Handler(() => {
            chosen = id
            changed.Fire()
          }),
        })
      const column = ui.col({ w: "full", gap: 3, role: "list" }, [
        ui.row({ key: "title", w: "full", h: 28, shrink: false, pl: 8, align: "center" }, [
          ui.text(I18n.T("mode.bots"), { size: 13, weight: 440, lineHeight: 16, color: "text-faint" }),
        ]),
        filter(undefined, I18n.T("automations.all"), ui.icon("bots", { size: 16, color: "text-faint" })),
        filter("from:automations", I18n.T("automations.title"), ui.icon("clock", { size: 16, color: "text-faint" })),
        filter("from:kanban", I18n.T("kanban.title"), ui.icon("kanban", { size: 16, color: "text-faint" })),
        ...(bots.list() ?? []).filter((bot) => !bot.broken).map((bot) => filter(bot.id, bot.name, tile(bot, bots.project(bot.directory)))),
      ])
      const page = ui.col({ w: "full", gap: 1 }, [
        ui.row({ key: "heading", w: "full", h: 28, shrink: false, pl: 12, align: "center", mb: 8 }, [
          ui.text(I18n.T("settings.general.row.interfaceMode.inbox"), { role: "heading", size: 13, weight: 530, lineHeight: 16, color: "text-chrome" }),
        ]),
        ...rows.map((row) =>
          listRow({
            key: `inbox-row-${row.id}`,
            label: row.title || I18n.T("session.untitled"),
            height: 40,
            lead: tile(bots.list()!.find((bot) => bot.id === row.bot)!, bots.project(bots.list()!.find((bot) => bot.id === row.bot)!.directory)),
            end: sessionEnd(row),
            onPress: view.Handler(() => void Tabs.Open({ sessionId: row.id })),
            onMenu: view.Handler(async (event) => await actions.menu(row, event.x!, event.y!)),
          }),
        ),
        rows.length
          ? null
          : ui.col({ key: "empty", w: "full", px: 16, py: 24, center: true }, [
              ui.text(I18n.T("inbox.empty"), { size: 13, lineHeight: 20, color: "text-faint" }),
            ]),
      ])
      return [column, page]
    },
  }
}
