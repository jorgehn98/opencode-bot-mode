// OpenCode's Automations screen for the bots' folders, from edge to edge as it is: the list and the chosen one.
import ui from "@opencode/ui"
import type { Bots } from "../bots/client"
import type { Fields } from "../bots/fields"
import { START_CARD } from "../kanban/column"
import type { Mode } from "../mode/mode"
import type { Page, Section } from "../mode/section"
import { automationsApi, type Automation } from "./api"
import { detailPane } from "./detail"
import { createAutomationDialog } from "./dialog"
import { byBot, listColumn } from "./list"
import { quieter, rule } from "./parts"
import { overPrompt, type Layout } from "../native"

export function createAutomations(ctx: WindowContext, bots: Bots, fields: Fields, section: Section, place: Layout, mode: Mode): Page {
  const I18n = ctx.GetService("I18n")
  const Server = ctx.GetService("Server")
  const Dialog = ctx.GetService("Dialog")
  const Drafts = ctx.GetService("Layout")
  const Toast = ctx.GetService("Toast")
  const System = ctx.GetService("System")
  const api = automationsApi(bots)
  const changed = ctx.CreateSignal()
  const search = ctx.CreateEditor()
  let items: Automation[] | undefined
  let failed = false
  let chosen: string | undefined
  /** "all", "b:<bot>" or "g:<group>". */
  let filter = "all"
  let attempt = 0
  let showDone = false
  let copied: string | undefined
  /** Asked to run and not back: OpenCode answers when it ends, and announces nothing when it starts. */
  const launched = new Set<string>()

  async function load() {
    if (!mode.isBots() || section.current() !== "automations") return
    const current = ++attempt
    const list = await api.list()
    if (current !== attempt) return
    failed = !list
    // The alarms of dated cards are the board's to show.
    items = list?.filter((item) => item.action.type !== "code" || item.action.code !== START_CARD) ?? items
    changed.Fire()
  }
  const reload = () => task.spawn(load)
  const ask = createAutomationDialog(ctx, bots, fields, api, reload)

  section.changed.Connect(() => {
    // Entering shows the first in sight, not what was chosen last time.
    if (section.current() !== "automations") chosen = undefined
    reload()
  })
  // How far off a run is changes by the minute, with nothing to announce it. Only with the screen in sight.
  let tick: TaskHandle | undefined
  function clock() {
    tick?.cancel()
    const inSight = mode.isBots() && section.current() === "automations"
    tick = inSight
      ? task.delay(60 - ((System.Now() / 1000) % 60), () => {
          // Spent: canceling itself would end this before the next one is set.
          tick = undefined
          changed.Fire()
          clock()
        })
      : undefined
  }
  section.changed.Connect(clock)
  mode.changed.Connect(clock)
  mode.changed.Connect(reload)
  bots.changed.Connect(reload)
  // OpenCode announces nothing about automations: what a run does is what tells to look again.
  for (const type of ["session.execution.", "session.created", "shell."]) Server.OnEvent(type).Connect(reload)

  /**
   * As OpenCode does: a new session with `/automation` written, of the bot of the chosen one or of the
   * filter, or General.
   */
  function create(selected?: Automation) {
    const bot = selected
      ? botOf(selected)
      : (bots.list()?.find((bot) => filter === `b:${bot.id}`) ?? bots.list()?.find((bot) => bot.id === "general"))
    if (bot) Drafts.NewDraft(bot.directory, `/automation ${I18n.T("automations.placeholder")}`)
  }

  async function act(item: Automation, verb: "pause" | "resume" | "run") {
    if (verb === "run") {
      launched.add(item.id)
      changed.Fire()
    }
    const reason = await api.act(item.id, verb)
    launched.delete(item.id)
    if (reason) Toast.Error(I18n.T("error.action"), reason)
    reload()
  }

  async function remove(item: Automation) {
    const sure = await overPrompt(() => Dialog.ConfirmAsync({
      title: I18n.T("automations.delete.title"),
      body: I18n.T("automations.delete.confirm", { name: item.name }),
      confirmLabel: I18n.T("common.delete"),
      cancelLabel: I18n.T("common.cancel"),
      destructive: true,
    }))
    if (!sure) return
    const reason = await api.remove(item.id)
    if (reason) Toast.Error(I18n.T("error.action"), reason)
    reload()
  }

  const botOf = (item: Automation) => bots.at(item.directory)!

  function visible() {
    const needle = search.Text().trim().toLocaleLowerCase()
    return (items ?? []).filter((item) => {
      const bot = botOf(item)
      if (!bot) return false
      if (filter !== "all" && filter !== `b:${bot.id}` && filter !== `g:${bot.group}`) return false
      return `${item.name} ${bot.name}`.toLocaleLowerCase().includes(needle)
    })
  }

  let forget: TaskHandle | undefined
  function copy(key: string, text: string) {
    System.CopyText(text)
    copied = key
    changed.Fire()
    forget?.cancel()
    forget = task.delay(2, () => {
      copied = undefined
      changed.Fire()
    })
  }

  const choices = () => [
    { value: "all", label: I18n.T("automations.all") },
    ...bots.groups().map((group) => ({ value: `g:${group.id}`, label: I18n.T("group.named", { name: group.name }) })),
    ...(bots.list() ?? []).filter((bot) => !bot.broken).map((bot) => ({ value: `b:${bot.id}`, label: bot.name })),
  ]

  /** Only with something to choose between. */
  function filters(view: View) {
    const several = new Set((items ?? []).map((item) => botOf(item)?.id)).size > 1
    if (!several && filter === "all") return null
    return ui.select({
      label: I18n.T("automations.filter"),
      value: filter,
      options: choices(),
      onChange: view.Handler((event) => {
        filter = event.value ?? "all"
        changed.Fire()
      }),
    })
  }

  const titleText = () => ui.text(I18n.T("automations.title"), { role: "heading", size: 13, weight: 530, lineHeight: 16, color: "text-chrome", grow: 1 })

  function empty(view: View) {
    const loading = !items && !failed
    return ui.col({ w: "full", h: "full" }, [
      ui.row({ key: "title", w: "full", h: 48, shrink: false, px: 12, align: "center" }, [titleText()]),
      ui.col({ w: "full", grow: 1, center: true, gap: 16, px: 24 }, [
        loading ? ui.loader({ size: 16 }) : ui.icon("clock", { size: 16, color: "icon-weak" }),
        ui.text(I18n.T(failed ? "automations.failed" : loading ? "automations.loading" : "automations.empty.title"), { role: "heading", size: 13, weight: 530, lineHeight: 20, color: "text-chrome", textAlign: "center" }),
        loading || failed ? null : ui.text(I18n.T("automations.empty.description"), { size: 13, lineHeight: 20, color: "text-muted", textAlign: "center" }),
        loading || failed ? null : ui.button({ text: I18n.T("automations.empty.cta"), variant: "neutral", size: "small", icon: "plus", onPress: view.Handler(() => create()) }),
      ]),
    ])
  }

  function screen(view: View) {
    if (!items?.length) return empty(view)
    // A bot or a group that is gone from the list takes its filter with it.
    if (!choices().some((choice) => choice.value === filter)) filter = "all"
    const shown = visible().map((item) => (launched.has(item.id) ? { ...item, running: true } : item))
    const active = byBot(shown, bots.list() ?? [], bots.groups(), botOf)
    const paused = shown.filter((item) => item.status === "paused")
    const done = shown.filter((item) => item.status === "done")
    const doneOpen = showDone || search.Text().trim() !== ""
    // The one chosen, or the first there is, folded or not, as OpenCode.
    const first = active[0]?.bots[0]?.own[0] ?? paused[0] ?? done[0]
    const selected = shown.find((item) => item.id === chosen) ?? first

    // OpenCode's measures: two columns side by side from 760, the list a little over a fifth of the panel.
    const width = place.panelWidth()
    const beside = width >= 760
    const listWidth = beside ? Math.round(Math.min(Math.max(width * 0.22, 250), 390)) : width
    const newLabel = I18n.T("automations.new")
    const list = listColumn(view, ctx, {
      width: listWidth,
      past: place.pastLeft(quieter(ctx.GetService("Theme"))),
      stacked: !beside,
      title: ui.row({ grow: 1, align: "center" }, [
        titleText(),
        ui.iconButton({ icon: "plus", size: "large", variant: "ghost-muted", label: newLabel, help: newLabel, onPress: view.Handler(() => create(selected)) }),
      ]),
      search,
      filter: filters(view),
      active,
      paused,
      done,
      doneOpen,
      none: !shown.length,
      selected,
      botOf,
      project: (bot) => bots.project(bot.directory),
      select: (item) => {
        chosen = item.id
        changed.Fire()
      },
      toggleDone: () => {
        showDone = !showDone
        changed.Fire()
      },
    })
    const detail =
      selected &&
      detailPane(view, ctx, {
        width: beside ? width - listWidth : width,
        stacked: !beside,
        item: selected,
        bot: botOf(selected),
        project: bots.project(botOf(selected).directory),
        copied,
        copy,
        act: (verb) => void act(selected, verb),
        edit: () => ask(selected),
        remove: () => void remove(selected),
      })
    const main = ui.col({ grow: 1, shrink: true, minW: 0, minH: 0, h: beside ? "full" : undefined }, [detail ?? null])
    if (beside) return ui.row({ w: "full", h: "full", align: "stretch" }, [list, ui.box({ w: 0.5, fill: "border-base" }), main])
    return ui.col({ w: "full", h: "full" }, [ui.col({ w: "full", h: "40%", minH: 166, shrink: false }, [list]), rule("under-list", "both"), main])
  }

  return {
    full: true,
    version: () => [changed, bots.changed, search].map((source) => source.Version()).join(":"),
    corner: () => (items?.length ? quieter(ctx.GetService("Theme")) : "bg-base"),
    render: (view) => [null, screen(view)],
  }
}
