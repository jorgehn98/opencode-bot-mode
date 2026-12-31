// "Pinned", above the bots: every bot's pinned sessions, with the measures of OpenCode's own pinned area.
// A whole row is dragged to reorder, as OpenCode's are: it lifts after 4 points, follows the pointer
// inside the section while the rows it passes step aside, and the press that ends a drag opens nothing.
import ui from "@opencode/ui"
import type { Bots } from "../bots/client"
import { tile } from "../bots/tile"
import type { SessionActions } from "./actions"
import { listRow, mark } from "./rows"
import { dot } from "./state"
import type { SessionStore } from "./store"

const SLOP = 4
/** A row and the gap after it. */
const STEP = 28 + 3

export function createPinned(
  ctx: WindowContext,
  { bots, sessions, actions }: { bots: Bots; sessions: SessionStore; actions: SessionActions },
) {
  const I18n = ctx.GetService("I18n")
  const Tabs = ctx.GetService("Tabs")
  const folded = ctx.GetService("Store").Value<boolean>("pinned-folded", false)
  const changed = ctx.CreateSignal()
  /** The row under the pointer while it is held: how far it was taken and where it would go. */
  let drag: { id: string; dy: number; to: number; lifted: boolean } | undefined

  function section(view: View, routed: string | undefined): UiNode[] {
    const rows = sessions.pinned()
    if (!rows.length) return []
    const open = !folded.Get()
    const header = ui.row(
      {
        key: "pinned-header",
        w: "full",
        h: 28,
        shrink: false,
        mt: 15,
        pl: 8,
        pr: 4,
        gap: 4,
        align: "center",
        radius: 6,
        hover: "surface-hover",
        role: "button",
        label: I18n.T("sidebar.recent.pinned"),
        focusable: true,
        onPress: view.Handler(() => {
          folded.Set(open)
          changed.Fire()
        }),
      },
      [
        ui.text(I18n.T("sidebar.recent.pinned"), { size: 13, weight: 440, lineHeight: 16, color: "text-faint" }),
        open
          ? null
          : ui.box({ h: 14, minW: 14, px: rows.length > 9 ? 4 : 0, ml: 2, radius: 7, fill: "surface-2", center: true }, [
              ui.text(String(rows.length), { size: 10, weight: 440, lineHeight: 10, color: "text-faint" }),
            ]),
      ],
    )
    if (!open) return [header]
    const from = rows.findIndex((row) => row.id === drag?.id)

    return [
      header,
      ...rows.map((row, place) => {
        const bot = bots.list()!.find((bot) => bot.id === row.bot)!
        const lifted = drag?.lifted === true && place === from
        let offset = 0
        if (lifted) offset = drag!.dy
        else if (drag?.lifted && from < place && place <= drag.to) offset = -STEP
        else if (drag?.lifted && drag.to <= place && place < from) offset = STEP
        return listRow({
          key: `pinned-${row.id}`,
          label: row.title || I18n.T("session.untitled"),
          selected: row.id === routed,
          lead: tile(bot, bots.project(bot.directory)),
          end: [mark(dot([row]))],
          onPress: view.Handler(() => void Tabs.Open({ sessionId: row.id })),
          onMenu: view.Handler(async (event) => await actions.menu(row, event.x!, event.y!)),
          drag: {
            offset,
            lifted,
            onDrag: view.Handler(async (event) => {
              // Its distances are from where the pointer was pressed, wherever the row is by then.
              if (event.phase === "down") drag = { id: row.id, dy: 0, to: place, lifted: false }
              if (drag?.id !== row.id) return
              if (event.phase === "move") {
                drag.lifted ||= rows.length > 1 && Math.hypot(event.dx!, event.dy!) >= SLOP
                if (!drag.lifted) return
                drag.dy = Math.min(Math.max(event.dy!, -place * STEP), (rows.length - 1 - place) * STEP)
                drag.to = place + Math.round(drag.dy / STEP)
                changed.Fire()
              }
              if (event.phase === "up") {
                const { lifted, to } = drag
                drag = undefined
                if (!lifted) return
                changed.Fire()
                // Escape ends the gesture too, and leaves the order as it was.
                if (to !== place && !event.cancelled) await sessions.reorder(rows[to]!, row.id, to > place)
              }
            }),
          },
        })
      }),
    ]
  }

  return { changed, section }
}
