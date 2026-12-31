// Editing an automation: its name, message or command, and when. A new one is asked for in a session.
import ui from "@opencode/ui"
import type { Bots } from "../bots/client"
import type { Fields } from "../bots/fields"
import { titled } from "../titled"
import { bodyOf, opensSession, withBody, type Automation, type AutomationsApi } from "./api"
import { changedTrigger, emptySchedule, scheduleOf, triggerOf, type Schedule } from "./schedule"

const KIND_TEXT = {
  once: "rune.automations.edit.once",
  interval: "rune.automations.edit.interval",
  daily: "rune.automations.edit.daily",
  cron: "rune.automations.edit.cron",
}
const UNIT_TEXT = { second: "rune.automations.edit.seconds", minute: "rune.automations.edit.minutes", hour: "rune.automations.edit.hours", day: "rune.automations.edit.days" }

export function createAutomationDialog(
  ctx: WindowContext,
  bots: Bots,
  fields: Fields,
  api: AutomationsApi,
  saved: () => void,
) {
  const Dialog = ctx.GetService("Dialog")
  const I18n = ctx.GetService("I18n")
  const changed = ctx.CreateSignal()
  const name = ctx.CreateEditor()
  const body = ctx.CreateEditor()
  const once = ctx.CreateEditor()
  const every = ctx.CreateEditor()
  const time = ctx.CreateEditor()
  const cron = ctx.CreateEditor()
  const editors = [name, body, once, every, time, cron]
  let edited: Automation
  let schedule: Schedule = emptySchedule()
  let busy = false
  let error = ""

  for (const editor of editors) editor.Changed.Connect(() => changed.Fire())

  const typed = (): Schedule => ({ ...schedule, once: once.Text(), every: every.Text(), time: time.Text(), cron: cron.Text() })
  const ready = () => !!name.Text().trim() && !!body.Text().trim() && !!triggerOf(typed())

  /** The schedule only if it changed. */
  function update(item: Automation) {
    const title = name.Text().trim()
    const trigger = changedTrigger(item.trigger, triggerOf(typed())!)
    return api.update(
      item.id,
      {
        name: title,
        ...(trigger ? { trigger } : {}),
        action: withBody(item.action, title, body.Text()),
      },
      bots.at(item.directory)?.workdir,
    )
  }

  async function save() {
    if (busy || !ready()) return
    busy = true
    error = ""
    changed.Fire()
    const failed = await update(edited)
    busy = false
    if (failed) {
      error = failed
      changed.Fire()
      return
    }
    Dialog.Close()
    saved()
  }

  const choice = <T extends string>(view: View, key: string, label: string, value: T, ids: Partial<Record<T, string>>, choose: (value: T) => void) =>
    fields.labelled(
      label,
      ui.segmented({
        key,
        label,
        value,
        items: (Object.entries(ids) as [string, string][]).map(([id, text]) => ({ id, label: I18n.T(text) })),
        onChange: view.Handler((event) => {
          if (!event.value) return
          choose(event.value as T)
          changed.Fire()
        }),
      }),
    )

  /** Two fields side by side, which the wide dialog has room for. */
  const pair = (first: UiNode, second: UiNode | null) =>
    second
      ? ui.row({ w: "full", gap: 12, align: "start" }, [
          ui.col({ grow: 1, shrink: true, minW: 0 }, [first]),
          ui.col({ grow: 1, shrink: true, minW: 0 }, [second]),
        ])
      : first

  /** Seconds only as OpenCode offers them: for a script, or for an interval already in seconds. */
  function units(): Partial<typeof UNIT_TEXT> {
    const { second, ...longer } = UNIT_TEXT
    return edited.action.type === "code" || schedule.unit === "second" ? UNIT_TEXT : longer
  }

  function when(view: View) {
    if (schedule.kind === "once") return [fields.field(I18n.T("automations.once"), once, { key: "once" })]
    if (schedule.kind === "cron") return [fields.field(I18n.T("rune.automations.edit.cron"), cron, { key: "cron" })]
    if (schedule.kind === "interval")
      return [
        pair(
          fields.field(I18n.T("rune.automations.edit.every"), every, { key: "every" }),
          choice(view, "unit", I18n.T("automations.unit"), schedule.unit, units(), (unit) => (schedule.unit = unit)),
        ),
      ]
    const days = fields.labelled(
        I18n.T("rune.automations.edit.daily"),
        ui.row(
          { gap: 4 },
          schedule.days.map((on, day) => {
            const name = I18n.T(`day.${day}`)
            return ui.button({
              key: `day-${day}`,
              // OpenCode's own short names: no cut of a long one works in every language.
              text: I18n.T("intl.date.weekdays.short").split("|")[day]!,
              label: name,
              size: "small",
              variant: on ? "neutral" : "ghost-muted",
              pressed: on,
              onPress: view.Handler(() => {
                schedule.days = schedule.days.map((other, index) => (index === day ? !on : other))
                changed.Fire()
              }),
            })
          }),
        ),
      )
    return [days, fields.field(I18n.T("rune.automations.edit.time"), time, { key: "time" })]
  }

  titled(ctx, () => ctx.AddDialog({
    id: "automation",
    title: I18n.T("rune.automations.edit.title"),
    size: "large",
    render: (view) => {
      const version = [changed, ...editors].map((source) => source.Version()).join(":")
      return view.Memo("automation", version, () => {
        // Nothing to draw before the first one is asked for.
        if (!edited) return ui.col({ w: "full" })
        const kind = edited.action.type
        const label = I18n.T(
          kind === "shell"
            ? "rune.automations.edit.command"
            : kind === "code" && !opensSession(edited.action)
              ? "rune.automations.edit.code"
              : "rune.automations.edit.prompt",
        )
        return ui.col({ w: "full", h: "full" }, [
          ui.dialogHeader({ title: I18n.T("rune.automations.edit.title"), closeLabel: I18n.T("common.close") }),
          ui.col({ w: "full", px: 16, gap: 12, grow: 1, shrink: true, minH: 0, scrollY: true }, [
            fields.field(I18n.T("rune.automations.edit.name"), name, { key: "name" }),
            fields.field(label, body, { key: "body", multiline: true, minH: 80 }),
            edited.trigger.type === "event"
              ? null
              : choice(view, "kind", I18n.T("rune.automations.edit.schedule"), schedule.kind, KIND_TEXT, (kind) => (schedule.kind = kind)),
            ...(edited.trigger.type === "event" ? [] : when(view)),
            fields.error(error),
          ]),
          ui.row({ w: "full", pad: 16, gap: 8, justify: "end" }, [
            ui.button({ text: I18n.T("common.cancel"), variant: "ghost", onPress: view.Handler(() => Dialog.Close()) }),
            ui.button({
              text: I18n.T("common.save"),
              variant: "contrast",
              disabled: busy || !ready(),
              onPress: view.Handler(save),
            }),
          ]),
        ])
      })
    },
  }))

  return function ask(item: Automation) {
    edited = item
    schedule = scheduleOf(item.trigger)
    busy = false
    error = ""
    name.SetText(item.name)
    body.SetText(bodyOf(item.action))
    once.SetText(schedule.once)
    every.SetText(schedule.every)
    time.SetText(schedule.time)
    cron.SetText(schedule.cron)
    changed.Fire()
    Dialog.Open("automation")
    task.defer(() => name.Focus())
  }
}
