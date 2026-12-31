// A new session in Bots mode: where OpenCode names the project and its folder, the bot and the folder it
// works in.
import ui from "@opencode/ui"
import type { Bots } from "../bots/client"
import { tile } from "../bots/tile"
import type { Mode } from "../mode/mode"
import type { Layout } from "../native"

export function addSelector(ctx: WindowContext, bots: Bots, mode: Mode, place: Layout) {
  const I18n = ctx.GetService("I18n")
  const Composer = ctx.GetService("Composer")
  const Drafts = ctx.GetService("Layout")

  ctx.AddSlot({
    id: "bot-selector",
    at: "new-session.composer.after",
    render: (view, props) => {
      if (!mode.isBots()) return null
      const bot = bots.at(props.directory)
      if (!bot) return null
      return view.Memo("selector", `${bot.id}:${bots.changed.Version()}`, () =>
        place.draftSelector(
          [
            tile(bot, bots.project(bot.directory)),
            ui.select({
              key: "bot",
              // As close to its tile as a project's name is.
              ml: -2,
              label: I18n.T("session.bot"),
              value: bot.id,
              options: (bots.list() ?? [])
                .filter((other) => !other.broken || other.id === bot.id)
                .map((other) => ({ value: other.id, label: other.name })),
              onChange: view.Handler((event) => {
                const next = bots.list()?.find((other) => other.id === event.value)
                // What is already typed goes along.
                if (next && next.id !== bot.id) Drafts.NewDraft(next.directory, Composer.Text() || undefined)
              }),
            }),
            ui.text(bot.workdir ?? bot.directory, {
              size: 13,
              weight: 440,
              lineHeight: 16,
              color: "text-faint",
              textAlign: "end",
              dir: "ltr",
              truncate: true,
              grow: 1,
              shrink: true,
              minW: 0,
            }),
          ],
        ),
      )
    },
  })
}
