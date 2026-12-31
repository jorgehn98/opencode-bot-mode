import plugin from "@opencode/plugin"
import { createAutomations } from "./automations/page"
import { addSettingsPage } from "./bot-settings/page"
import { createBots } from "./bots/client"
import { createFields } from "./bots/fields"
import { addList } from "./bots/list"
import { createBotMenu } from "./bots/menu"
import { createNewBot } from "./bots/new-bot"
import { addHome } from "./home/home"
import { createLibrary } from "./library/store"
import { createMenu } from "./menu"
import { createInbox } from "./inbox/page"
import { createKanban } from "./kanban/page"
import { createMode } from "./mode/mode"
import { createSection } from "./mode/section"
import { layout } from "./native"
import { startOnBotModel } from "./new-session/model"
import { addSelector } from "./new-session/selector"
import { createActions } from "./sessions/actions"
import { theme } from "./sessions/rows"
import { createSearch } from "./sessions/search"
import { createSessions } from "./sessions/store"

export default plugin.defineWindow((ctx) => {
  theme.dark = () => ctx.GetService("Theme").IsDark()
  const bots = createBots(ctx)
  const mode = createMode(ctx, bots)
  const sessions = createSessions(ctx, bots)
  const openMenu = createMenu(ctx)
  const actions = createActions(ctx, bots, sessions, openMenu)
  const fields = createFields()
  const place = layout(ctx)
  const library = createLibrary(ctx, bots)
  const newBot = createNewBot(ctx, bots, fields)
  const settings = addSettingsPage(ctx, bots, library, place, newBot)
  const menu = createBotMenu(ctx, bots, settings, openMenu)
  const section = createSection(ctx)
  const parts = { bots, mode, place, sessions, actions, menu, section }
  addList(ctx, { ...parts, search: createSearch(ctx, parts) })
  const pages = {
    automations: createAutomations(ctx, bots, fields, section, place, mode),
    kanban: createKanban(ctx, { bots, fields, sessions, section, mode }),
    inbox: createInbox(ctx, parts),
  }
  addHome(ctx, { ...parts, pages, newBot: () => newBot(settings) })
  addSelector(ctx, bots, mode, place)
  startOnBotModel(ctx, bots, mode)
})
