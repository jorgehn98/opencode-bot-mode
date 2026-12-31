// A bot's own page, as a project's: General and Extensions. Each thing is saved as it changes.
import ui from "@opencode/ui"
import type { BotChanges, BotSummary, Methods, ModelChoice } from "../../contract/types"
import type { Bots } from "../bots/client"
import { tile } from "../bots/tile"
import { groupSelect } from "../groups/select"
import type { Extensions } from "./extensions"
import { shortPath } from "./folder"
import { muted, tall, title as heading } from "./layout"
import type { createModelPanel } from "./model"
import { createText, type Text } from "./text"

/** Those of OpenCode's "Edit project". */
const COLORS = ["orange", "yellow", "cyan", "green", "red", "pink", "blue", "purple", "gray"] as const
/** Those OpenCode takes for a project. */
const IMAGES = ["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp", "ico"]
const TEXTS = ["name", "description", "identity", "memory"] as const
type Field = (typeof TEXTS)[number]

export function createBotPage(
  ctx: WindowContext,
  bots: Bots,
  extensions: Extensions,
  models: ReturnType<typeof createModelPanel>,
  top: () => void,
) {
  const I18n = ctx.GetService("I18n")
  const Workspace = ctx.GetService("Workspace")
  const changed = ctx.CreateSignal()
  let id = ""
  let tab: "general" | "extensions" = "general"
  let settings: Methods["get"]["output"] | undefined
  /** OpenCode's default model, what a bot without its own runs on. */
  let usual: ModelChoice | undefined
  /** Why the bot could not be read. */
  let error = ""
  let attempt = 0

  async function update(bot: string, changes: BotChanges) {
    const answer = await bots.call("update", { ...changes, id: bot })
    if (!answer.ok) bots.explain(answer.error)
    return answer.ok
  }
  const texts = Object.fromEntries(TEXTS.map((field) => [field, createText(ctx, (bot, text) => update(bot, { [field]: text }))])) as Record<
    Field,
    Text
  >
  const commit = () => TEXTS.forEach((field) => task.spawn(texts[field].commit))
  /** A bot is entered on its General, as a project. */
  const enter = (bot: string) => {
    tab = "general"
    task.spawn(load, bot)
  }

  async function load(bot: string) {
    if (bot !== id) settings = undefined
    id = bot
    error = ""
    const turn = ++attempt
    changed.Fire()
    usual = await bots.defaultModel()
    const answer = await bots.call("get", { id: bot })
    // A newer reading is on its way.
    if (turn !== attempt) return
    if (!answer.ok) {
      settings = undefined
      error = I18n.T(`error.${answer.error}`)
      return changed.Fire()
    }
    settings = answer.value
    for (const field of TEXTS) texts[field].fill(bot, answer.value[field] ?? "")
    changed.Fire()
  }

  const button = (view: View, key: string, text: string, press: () => unknown, label = text) =>
    ui.button({ key, text, label, size: "small", variant: "neutral", onPress: view.Handler(press) })

  function setting(key: string, title: string, description: string | undefined, control: UiNode) {
    return ui.settingsRow({ key, id: `bot-${key}`, title, description }, control)
  }

  function input(field: Field, label: string, minH?: number) {
    return ui.field({ editor: texts[field].editor, label, w: minH ? "full" : 195, ...(minH ? { multiline: true, minH } : {}) })
  }

  const file = (field: "identity" | "memory", minH: number) =>
    tall(field, I18n.T(`bot.${field}`), I18n.T(`bot.${field}.hint`), input(field, I18n.T(`bot.${field}`), minH))

  function icon(view: View, bot: BotSummary) {
    const project = bots.project(bot.directory)
    const choose = async () => {
      const picked = await Workspace.PickFileAsync({ title: I18n.T("dialog.project.edit.icon"), extensions: IMAGES })
      if (picked?.[0]) await bots.setIcon(bot.directory, picked[0])
    }
    const drop = async (path: string | undefined) => {
      if (path && IMAGES.includes(path.split(".").at(-1)!.toLowerCase())) await bots.setIcon(bot.directory, path)
    }
    return ui.frame({ direction: "row", gap: 8, align: "center", onFileDrop: view.Handler((event) => task.spawn(drop, event.paths?.[0])) }, [
      project?.icon?.override
        ? button(view, "remove", I18n.T("dialog.server.menu.remove"), () => bots.setIcon(bot.directory, undefined), I18n.T("bot.icon.remove"))
        : null,
      ui.row(
        { key: "choose", radius: 6, pad: 4, hover: "surface-hover", role: "button", label: I18n.T("bot.icon.choose"), focusable: true, onPress: view.Handler(choose) },
        [tile(bot, project, 32)],
      ),
    ])
  }

  function colors(view: View, bot: BotSummary) {
    const color = bots.project(bot.directory)?.icon?.color
    return ui.row(
      { gap: 4 },
      COLORS.map((name) =>
        ui.row(
          {
            key: name,
            w: 24,
            h: 24,
            radius: 7,
            center: true,
            border: name === color ? "text-strong" : undefined,
            borderWidth: 1.5,
            role: "button",
            label: I18n.T(`common.color.${name}`),
            focusable: true,
            onPress: view.Handler(() => bots.setColor(bot.directory, name)),
          },
          [ui.box({ w: 18, h: 18, radius: 5, fill: name === "gray" ? "surface-4" : `avatar-${name}` })],
        ),
      ),
    )
  }

  /** The path is the button. Choosing the bot's own folder is having no other. */
  function workFolder(view: View, bot: BotSummary, folder: string | undefined) {
    const choose = async () => {
      const picked = await Workspace.PickDirectoryAsync({ title: I18n.T("bot.workdir") })
      if (picked) await update(bot.id, { workdir: picked === bot.directory ? null : picked })
    }
    const path = folder ?? bot.directory
    return ui.button({
      key: "workdir",
      text: shortPath(path, bots.home()),
      label: I18n.T("bot.workdir"),
      help: path,
      size: "small",
      variant: "neutral",
      onPress: view.Handler(choose),
    })
  }

  function general(view: View, bot: BotSummary, value: Methods["get"]["output"]) {
    const shown = value.model ?? usual
    const gone = value.group && !bots.groups().some((group) => group.id === value.group)
    const model = (key: string, label: string, text: string, press: () => unknown) =>
      setting(key, label, undefined, button(view, `${key}-button`, text, press, label))
    return ui.settingsList({ key: "general" }, [
      setting("name", I18n.T("rune.automations.edit.name"), I18n.T("bot.name.hint"), input("name", I18n.T("rune.automations.edit.name"))),
      setting("description", I18n.T("bot.description"), I18n.T("bot.description.hint"), input("description", I18n.T("bot.description"))),
      setting("icon", I18n.T("dialog.project.edit.icon"), I18n.T("bot.icon.hint"), icon(view, bot)),
      setting("color", I18n.T("dialog.project.edit.color"), I18n.T("bot.color.hint"), colors(view, bot)),
      setting(
        "group",
        I18n.T("bot.group"),
        I18n.T(gone ? "group.gone" : "bot.group.hint"),
        groupSelect(view, I18n, bots, value.group, (group) => task.spawn(update, bot.id, { group: group ?? null })),
      ),
      model("model", I18n.T("bot.model"), shown ? models.name(shown) : "", () =>
        models.open("model-button", { value: shown, choose: (model) => task.spawn(update, bot.id, { model }) }),
      ),
      file("identity", 120),
      file("memory", 80),
      setting("workdir", I18n.T("bot.workdir"), I18n.T("bot.workdir.hint"), workFolder(view, bot, value.workdir)),
    ])
  }

  const TABS: Array<["general" | "extensions", string, IconName]> = [
    ["general", "settings.general.section.general", "folder"],
    ["extensions", "settings.tab.extensions", "extensions"],
  ]

  function select(next: "general" | "extensions") {
    commit()
    tab = next
    changed.Fire()
    top()
  }

  const tabs = () => TABS.map(([id, words, icon]) => ({ label: I18n.T(words), icon, on: tab === id, press: () => select(id) }))

  const title = (bot: BotSummary) => [
    tile(bot, bots.project(bot.directory), 32),
    heading(bot.name, { truncate: true, grow: 1 }),
  ]

  function body(view: View, bot: BotSummary) {
    if (bot.broken) return muted(I18n.T("error.broken"))
    if (error && bot.id === id) return ui.text(error, { size: 13, lineHeight: 18, color: "status-danger", role: "alert" })
    if (!settings || bot.id !== id) return ui.col({ w: "full", py: 24, center: true }, [ui.loader({ size: 16 })])
    return tab === "general" ? general(view, bot, settings) : extensions.render(view, { kind: "bot", id: bot.id, group: settings.group })
  }

  /** With the tabs inside the page, where OpenCode's menu cannot be covered. */
  function render(view: View, bot: BotSummary) {
    const usable = !bot.broken && !!settings && bot.id === id
    return [
      ui.row({ w: "full", gap: 12, align: "center" }, title(bot)),
      usable
        ? ui.tabs({
            key: "tabs",
            variant: "underline",
            value: tab,
            items: TABS.map(([id, words]) => ({ id, label: I18n.T(words) })),
            onChange: view.Handler((event) => select(event.value === "extensions" ? "extensions" : "general")),
          })
        : null,
      body(view, bot),
    ]
  }

  return { changed, editors: TEXTS.map((field) => texts[field].editor), enter, load, commit, render, tabs, title, body }
}
