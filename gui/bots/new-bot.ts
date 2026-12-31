import ui from "@opencode/ui"
import { titled } from "../titled"
import type { Bots } from "./client"
import type { Fields } from "./fields"

export function createNewBot(ctx: WindowContext, bots: Bots, fields: Fields) {
  const Dialog = ctx.GetService("Dialog")
  const I18n = ctx.GetService("I18n")
  const changed = ctx.CreateSignal()
  const name = ctx.CreateEditor()
  const description = ctx.CreateEditor()
  let busy = false
  let done: (id: string) => void
  let error = ""

  async function create() {
    if (busy) return
    busy = true
    error = ""
    changed.Fire()
    const answer = await bots.call("create", { name: name.Text(), description: description.Text() })
    busy = false
    if (!answer.ok) {
      error = I18n.T(`error.${answer.error}`)
      changed.Fire()
      return
    }
    Dialog.Close()
    await bots.reload()
    done(answer.value.id)
  }

  name.Changed.Connect(() => changed.Fire())
  name.Submitted.Connect(() => task.spawn(create))

  titled(ctx, () => ctx.AddDialog({
    id: "new-bot",
    title: I18n.T("bot.new"),
    size: "normal",
    render: (view) => {
      const version = `${changed.Version()}:${name.Version()}:${description.Version()}`
      return view.Memo("new-bot", version, () =>
        ui.col({ w: "full" }, [
          ui.dialogHeader({ title: I18n.T("bot.new"), closeLabel: I18n.T("common.close") }),
          ui.col({ w: "full", px: 16, gap: 12 }, [
            fields.field(I18n.T("rune.automations.edit.name"), name, { key: "name" }),
            fields.field(I18n.T("bot.description"), description, { key: "description" }),
            fields.error(error),
          ]),
          ui.row({ w: "full", pad: 16, gap: 8, justify: "end" }, [
            ui.button({ text: I18n.T("common.cancel"), variant: "ghost", onPress: view.Handler(() => Dialog.Close()) }),
            ui.button({
              text: I18n.T("action.create"),
              variant: "contrast",
              disabled: busy || !name.Text().trim(),
              onPress: view.Handler(create),
            }),
          ]),
        ]),
      )
    },
  }))

  /** `then`: what follows creating one. */
  return function ask(then: (id: string) => void) {
    done = then
    name.SetText("")
    description.SetText("")
    error = ""
    changed.Fire()
    Dialog.Open("new-bot")
    task.defer(() => name.Focus())
  }
}
