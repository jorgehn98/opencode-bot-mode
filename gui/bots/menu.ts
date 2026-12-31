// A bot's context menu, the same in the sidebar and on Home.
import { shortPath } from "../bot-settings/folder"
import type { BotSummary } from "../../contract/types"
import { automationsApi } from "../automations/api"
import type { Bots } from "./client"
import type { MenuAt, OpenMenu } from "../menu"
import { overPrompt } from "../native"

export function createBotMenu(ctx: WindowContext, bots: Bots, settings: (id: string) => void, openMenu: OpenMenu) {
  const I18n = ctx.GetService("I18n")
  const Dialog = ctx.GetService("Dialog")
  const Drafts = ctx.GetService("Layout")
  const Tabs = ctx.GetService("Tabs")
  const Sessions = ctx.GetService("Sessions")
  const Commands = ctx.GetService("Commands")
  const automations = automationsApi(bots)

  async function rename(bot: BotSummary) {
    const name = await overPrompt(() => Dialog.PromptAsync({
      title: I18n.T("common.rename"),
      initial: bot.name,
      confirmLabel: I18n.T("common.save"),
      cancelLabel: I18n.T("common.cancel"),
    }))
    if (!name?.trim() || name.trim() === bot.name) return
    const answer = await bots.call("update", { id: bot.id, name })
    if (!answer.ok) return bots.explain(answer.error)
  }

  async function remove(bot: BotSummary) {
    const sure = await overPrompt(() => Dialog.ConfirmAsync({
      title: I18n.T("bot.delete.title", { name: bot.name }),
      body: I18n.T("bot.delete.body", { path: shortPath(`${bots.root()}/trash`, bots.home()) }),
      confirmLabel: I18n.T("common.delete"),
      cancelLabel: I18n.T("common.cancel"),
      destructive: true,
    }))
    if (!sure) return
    // Its chats are archived and its tabs closed, so that none is left pointing at nothing.
    const mine = Tabs.List().filter(
      (tab) => tab.sessionId && bots.at(Sessions.Get(tab.sessionId)?.directory)?.id === bot.id,
    )
    // Its automations go first: without its folder in the lists, they would run unseen.
    const scheduled = await automations.list()
    if (!scheduled) return bots.explain("unavailable")
    for (const item of scheduled.filter((item) => item.directory === bot.directory)) {
      if (await automations.remove(item.id)) return bots.explain("unavailable")
    }
    const answer = await bots.call("remove", { id: bot.id })
    if (!answer.ok) return bots.explain(answer.error)
    for (const tab of mine) Tabs.Close(tab.id)
    await Commands.Run("home")
  }

  /** `closed` runs as the menu goes, before what was picked does. */
  return async function menu(bot: BotSummary, at: MenuAt, closed?: () => void) {
    // A broken bot can only go.
    if (bot.broken) {
      const only = await openMenu({
        ...at,
        label: bot.name,
        items: [{ id: "delete", title: I18n.T("action.delete.more"), danger: true }],
      })
      closed?.()
      if (only === "delete") await remove(bot)
      return
    }
    const picked = await openMenu({
      ...at,
      label: bot.name,
      items: [
        { id: "new", title: I18n.T("command.session.new") },
        { id: "settings", title: I18n.T("bot.settings") },
        { id: "rename", title: I18n.T("common.rename") },
        ...(bot.id === "general" ? [] : [{ id: "delete", title: I18n.T("action.delete.more"), danger: true }]),
      ],
    })
    closed?.()
    if (picked === "new") Drafts.NewDraft(bot.directory)
    if (picked === "settings") settings(bot.id)
    if (picked === "rename") await rename(bot)
    if (picked === "delete") await remove(bot)
  }
}

export type BotMenu = ReturnType<typeof createBotMenu>
