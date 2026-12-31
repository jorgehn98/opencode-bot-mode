// The Bots page of OpenCode's Settings, as its Projects page: the bots, the groups and what every bot
// shares. A bot and a group have a page of their own.
import ui from "@opencode/ui"
import type { BotSummary, ModelChoice } from "../../contract/types"
import type { Bots } from "../bots/client"
import { overPrompt, type Layout as Place } from "../native"
import { tile } from "../bots/tile"
import type { LibraryStore } from "../library/store"
import { titled } from "../titled"
import { createBotPage } from "./bot"
import { compactionSelect } from "./compaction"
import { createExtensions } from "./extensions"
import { createModelPanel } from "./model"
import { entries, heading, muted, tall, title } from "./layout"
import { createTabs } from "./tabs"
import { createText } from "./text"

type At = { page: "list" } | { page: "bot" | "group"; id: string }

export function addSettingsPage(
  ctx: WindowContext,
  bots: Bots,
  library: LibraryStore,
  place: Place,
  create: (then: (id: string) => void) => void,
) {
  const I18n = ctx.GetService("I18n")
  const App = ctx.GetService("App")
  const Dialog = ctx.GetService("Dialog")
  const Layout = ctx.GetService("Layout")
  const extensions = createExtensions(ctx, bots, library)
  const models = createModelPanel(ctx, bots)
  const botPage = createBotPage(ctx, bots, extensions, models, top)
  const changed = ctx.CreateSignal()
  const search = ctx.CreateEditor()
  let at: At = { page: "list" }
  let shown = false

  async function save(method: "common" | "group", input: object) {
    const answer = await bots.call(method, input)
    if (!answer.ok) bots.explain(answer.error)
    return answer.ok
  }
  const rules = createText(ctx, (_, text) => save("common", { rules: text }))
  const groupName = createText(ctx, (id, name) => save("group", { id, name }))
  const groupRules = createText(ctx, (id, text) => save("group", { id, rules: text }))

  const groupTabs = createTabs(
    ctx,
    () => {
      for (const text of [groupName, groupRules]) task.spawn(text.commit)
      extensions.enter()
    },
    top,
  )

  function fill() {
    rules.fill("common", bots.common().rules)
    const group = at.page === "group" ? bots.groups().find((other) => other.id === (at as { id: string }).id) : undefined
    if (group) {
      groupName.fill(group.id, group.name)
      groupRules.fill(group.id, group.rules ?? "")
    }
    changed.Fire()
  }

  /** OpenCode keeps the scroll of its page: opening it again, as it is, starts it at the top. */
  function top() {
    Layout.OpenSettings("bots")
  }

  /** What is being typed is saved before its field goes. */
  function move(to: At) {
    for (const text of [rules, groupName, groupRules]) task.spawn(text.commit)
    botPage.commit()
    extensions.enter()
    at = to
    if (to.page === "bot") botPage.enter(to.id)
    if (to.page === "group") groupTabs.reset()
    fill()
  }

  function go(to: At) {
    move(to)
    top()
  }

  async function newGroup() {
    const name = await overPrompt(() =>
      Dialog.PromptAsync({
        title: I18n.T("tabs.groups.new"),
        placeholder: I18n.T("rune.automations.edit.name"),
        confirmLabel: I18n.T("action.create"),
        cancelLabel: I18n.T("common.cancel"),
      }),
    )
    if (!name?.trim()) return
    const answer = await bots.call("group", { name })
    if (!answer.ok) return void bots.explain(answer.error)
    await bots.reload()
    go({ page: "group", id: answer.value.id })
  }

  async function removeGroup(id: string) {
    const sure = await overPrompt(() =>
      Dialog.ConfirmAsync({
        title: I18n.T("group.delete.title", { name: groupName.editor.Text() }),
        body: I18n.T("group.delete.body"),
        confirmLabel: I18n.T("common.delete"),
        cancelLabel: I18n.T("common.cancel"),
        destructive: true,
      }),
    )
    if (!sure) return
    const answer = await bots.call("removeGroup", { id })
    if (!answer.ok) return bots.explain(answer.error)
    await bots.reload()
    go({ page: "list" })
  }

  const field = (text: typeof rules, label: string, extra: { multiline?: boolean; minH?: number } = {}) =>
    ui.field({ editor: text.editor, label, w: extra.multiline ? "full" : 195, ...extra })

  const leave = () => go({ page: "list" })
  const back = (view: View) =>
    ui.row({ w: "full" }, [
      ui.button({ text: I18n.T("settings.back"), icon: "arrow-left", size: "small", variant: "ghost-muted", onPress: view.Handler(leave) }),
    ])

  function list(view: View) {
    const needle = search.Text().trim().toLocaleLowerCase()
    const found = (bots.list() ?? []).filter((bot) => bot.name.toLocaleLowerCase().includes(needle))
    const members = (group: string) =>
      (bots.list() ?? []).filter((bot) => bot.group === group).map((bot) => bot.name).join(", ")
    const groups = bots.groups()
    return [
      found.length
        ? entries(
            view,
            "bots",
            found.map((bot) => botEntry(view, bot)),
          )
        : muted(I18n.T("settings.search.none")),
      ui.col({ w: "full", gap: 12 }, [
        heading(
          I18n.T("group.title"),
          ui.button({
            text: I18n.T("tabs.groups.new"),
            icon: "plus",
            size: "small",
            variant: "ghost-muted",
            onPress: view.Handler(newGroup),
          }),
        ),
        groups.length
          ? entries(
              view,
              "groups",
              groups.map((group) => ({
                key: group.id,
                label: group.name,
                press: () => go({ page: "group", id: group.id }),
                children: [
                  ui.text(group.name, { size: 13, weight: 530, lineHeight: 20, color: "text-strong" }),
                  ui.text(members(group.id), { size: 13, lineHeight: 20, color: "text-muted", truncate: true, grow: 1, shrink: true, minW: 0 }),
                ],
              })),
            )
          : muted(I18n.T("group.empty")),
      ]),
      title(I18n.T("settings.all"), { mt: 8 }),
      ui.settingsList({ key: "common" }, [
        ui.settingsRow(
          { id: "compaction", title: I18n.T("bot.compaction"), description: I18n.T("settings.compaction") },
          compactionSelect(view, I18n, bots.common().compaction, (value) => task.spawn(save, "common", { compaction: value })),
        ),
        ui.settingsRow(
          { id: "review", title: I18n.T("settings.review"), description: I18n.T("settings.review.hint") },
          ui.switch({
            checked: bots.common().review,
            label: I18n.T("settings.review"),
            onChange: view.Handler(async () => await save("common", { review: !bots.common().review })),
          }),
        ),
        bots.common().review ? reviewModel(view) : null,
        tall("rules", I18n.T("settings.rules"), undefined, field(rules, I18n.T("settings.rules"), { multiline: true, minH: 80 })),
      ]),
      ui.col({ w: "full", gap: 12 }, [
        heading(I18n.T("settings.tab.extensions")),
        muted(I18n.T("settings.all.extensions")),
        extensions.render(view, { kind: "common" }),
      ]),
    ]
  }

  /** The model of the daily review: none means each bot's own, and there is a way back to it. */
  function reviewModel(view: View) {
    const chosen = bots.common().reviewModel
    const choose = (model: ModelChoice | null) => task.spawn(save, "common", { reviewModel: model })
    const label = I18n.T("settings.review.model")
    return ui.settingsRow(
      { id: "review-model", title: label },
      ui.row({ gap: 8, align: "center" }, [
        chosen
          ? ui.button({ text: I18n.T("settings.review.model.own"), size: "small", variant: "ghost-muted", onPress: view.Handler(() => choose(null)) })
          : null,
        ui.button({
          key: "review-model-button",
          text: chosen ? models.name(chosen) : I18n.T("settings.review.model.own"),
          help: label,
          size: "small",
          variant: "neutral",
          onPress: view.Handler(() => models.open("review-model-button", { value: chosen, choose })),
        }),
      ]),
    )
  }

  const groupTitle = () => title(groupName.editor.Text())

  const botEntry = (view: View, bot: BotSummary) => ({
    key: bot.id,
    label: bot.name,
    help: bot.directory,
    press: () => go({ page: "bot", id: bot.id }),
    children: [
      tile(bot, bots.project(bot.directory)),
      ui.text(bot.name, { size: 13, weight: 530, lineHeight: 20, color: "text-strong", truncate: true, grow: 1 }),
    ],
  })

  function groupBody(view: View, id: string) {
    if (groupTabs.current() === "extensions") return [extensions.render(view, { kind: "group", id })]
    const members = (bots.list() ?? []).filter((bot) => bot.group === id)
    return [
      ui.settingsList({ key: "group" }, [
        ui.settingsRow({ id: "group-name", title: I18n.T("rune.automations.edit.name") }, field(groupName, I18n.T("rune.automations.edit.name"))),
        tall("group-rules", I18n.T("group.rules"), undefined, field(groupRules, I18n.T("group.rules"), { multiline: true, minH: 120 })),
      ]),
      ui.col({ w: "full", gap: 12 }, [
        heading(I18n.T("mode.bots")),
        members.length ? entries(view, "members", members.map((bot) => botEntry(view, bot))) : muted(I18n.T("group.bots.empty")),
      ]),
      ui.row({ w: "full" }, [
        ui.button({ text: I18n.T("action.delete.more"), variant: "danger", onPress: view.Handler(() => removeGroup(id)) }),
      ]),
    ]
  }

  titled(ctx, () => ctx.AddSettingsPage({
    id: "bots",
    title: I18n.T("mode.bots"),
    icon: "bots",
    // The list draws its own description: under OpenCode's, its header's fade reaches the cards of a bot's page.
    renderActions: (view) =>
      view.Memo("add", changed.Version(), () =>
        at.page === "list"
          ? ui.button({ text: I18n.T("settings.add"), icon: "plus", variant: "ghost-muted", onPress: view.Handler(() => create((id) => go({ page: "bot", id }))) })
          : null,
      ),
    render: (view) => {
      // Read when the page is first drawn, and followed by events from then on.
      if (!shown) {
        shown = true
        task.defer(() => {
          fill()
          task.spawn(library.load)
        })
      }
      const typed = [rules.editor, groupName.editor, groupRules.editor, search, ...botPage.editors]
      const version = [changed, botPage.changed, botPage.tabs.changed, groupTabs.changed, extensions.changed, library.changed, bots.changed, place.changed, ...typed]
        .map((source) => source.Version())
        .join(":")
      return view.Memo("bots", `${version}:${place.over()}`, () => {
        const bot = at.page === "bot" ? (bots.list() ?? []).find((bot) => bot.id === (at as { id: string }).id) : undefined
        const gone = at.page === "bot" ? !bot : at.page === "group" && !bots.groups().some((group) => group.id === (at as { id: string }).id)
        if (gone) {
          at = { page: "list" }
          extensions.enter()
          // The page's own button, which may be drawn already.
          task.defer(() => changed.Fire())
        }
        if (at.page === "list") {
          const searching = place.searchBox(view, search, I18n.T("settings.search"), I18n.T("common.clear"))
          return place.described(I18n.T("settings.description"), searching, ui.col({ w: "full", gap: 16 }, list(view)))
        }
        if (place.settingsMenu.fits()) {
          const menu = { label: I18n.T("settings.back"), icon: "arrow-left" as const, press: leave }
          return ui.col(
            { w: "full" },
            bot
              ? place.settingsMenu.page(view, menu, botPage.tabs.menu(), botPage.title(bot), [botPage.body(view, bot)])
              : place.settingsMenu.page(view, menu, groupTabs.menu(), [groupTitle()], groupBody(view, at.id)),
          )
        }
        const content = bot ? botPage.render(view, bot) : [groupTitle(), groupTabs.bar(view), ...groupBody(view, at.id)]
        return ui.col({ w: "full", gap: 16 }, [back(view), ...content])
      })
    },
  }))

  bots.changed.Connect(() => {
    if (!shown) return
    fill()
    // An edit made elsewhere shows up, unless it would discard what is being typed here.
    if (at.page === "bot") task.spawn(botPage.load, at.id)
  })
  App.RouteChanged.Connect((route) => {
    // Also from one page of Settings to another. Not on arriving, which is told late: one may be open by then.
    if (route.settingsPage !== "bot-mode.bots") extensions.enter()
    // A folder may have moved since the library was last looked at.
    if (route.kind === "settings") {
      if (shown) task.spawn(library.load)
    } else if (at.page !== "list") move({ page: "list" })
    else rules.commit()
  })

  /** Settings at a bot's own page. */
  return function show(id: string) {
    go({ page: "bot", id })
  }
}
