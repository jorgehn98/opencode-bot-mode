// A card's record with its timeline and the user's comment, and creating or changing a card.
import ui from "@opencode/ui"
import type { Card, CardEntry } from "../../contract/types"
import { emptySchedule, triggerOf } from "../automations/schedule"
import type { Bots } from "../bots/client"
import type { Fields } from "../bots/fields"
import type { SessionStore } from "../sessions/store"
import { titled } from "../titled"
import { columnOf, waitsOn } from "./column"
import { overPrompt } from "../native"

/** The date and the card it waits for, of one not started. */
export function startsWhen(I18n: I18nService, item: Card, cards: Card[]) {
  if (item.session || item.done) return ""
  const other = cards.find((card) => card.id === item.waitsFor)
  return [
    item.due ? I18n.Date(item.due, "monthDayTime") : "",
    item.waitsFor ? I18n.T("kanban.waits", { name: other?.title ?? item.waitsFor }) : "",
  ]
    .filter(Boolean)
    .join(" · ")
}

export function createCardDialogs(
  ctx: WindowContext,
  parts: { bots: Bots; fields: Fields; sessions: SessionStore },
  cards: { get(): Card[]; changed: ReturnType<WindowContext["CreateSignal"]>; reload(): void },
) {
  const { bots, fields, sessions } = parts
  const Dialog = ctx.GetService("Dialog")
  const I18n = ctx.GetService("I18n")
  const System = ctx.GetService("System")
  const Tabs = ctx.GetService("Tabs")
  const changed = ctx.CreateSignal()
  const title = ctx.CreateEditor()
  const description = ctx.CreateEditor()
  const date = ctx.CreateEditor()
  const comment = ctx.CreateEditor()
  const editors = [title, description, date, comment]
  /** The card whose record is open, or the one being changed. */
  let shown: string | undefined
  let bot = ""
  let waitsFor = ""
  let busy = false
  for (const editor of editors) editor.Changed.Connect(() => changed.Fire())

  const version = () => [changed, cards.changed, sessions.changed, bots.changed, ...editors].map((s) => s.Version()).join(":")
  const card = () => cards.get().find((other) => other.id === shown)
  const nameOf = (id: string) => bots.list()?.find((other) => other.id === id)?.name ?? id
  const usable = () => (bots.list() ?? []).filter((other) => !other.broken)

  const footer = (buttons: (UiNode | null)[]) => ui.row({ w: "full", pad: 16, gap: 8, justify: "end" }, buttons)
  const body = (children: (UiNode | null)[]) =>
    ui.col({ w: "full", px: 16, gap: 12, grow: 1, shrink: true, minH: 0, scrollY: true }, children)
  const header = (text: string) => ui.dialogHeader({ title: text, closeLabel: I18n.T("common.close") })
  const note = (text: string) => ui.text(text, { size: 13, lineHeight: 20, color: "text-muted", wrap: true, selectable: true })

  async function send() {
    const item = card()
    const text = comment.Text().trim()
    if (!item || !text || busy) return
    busy = true
    const answer = await bots.call("commentCard", { id: item.id, text })
    busy = false
    if (!answer.ok) return bots.explain(answer.error)
    // Only what was sent: meanwhile something else may be typed, here or in another card.
    if (shown === item.id && comment.Text().trim() === text) comment.SetText("")
    cards.reload()
  }

  async function remove(item: Card) {
    Dialog.Close()
    const sure = await overPrompt(() => Dialog.ConfirmAsync({
      title: I18n.T("kanban.delete.title", { name: item.title }),
      body: I18n.T("kanban.delete.body"),
      confirmLabel: I18n.T("common.delete"),
      cancelLabel: I18n.T("common.cancel"),
      destructive: true,
    }))
    if (!sure) return
    const answer = await bots.call("removeCard", { id: item.id })
    if (!answer.ok) return bots.explain(answer.error)
    cards.reload()
  }

  const entry = (line: CardEntry) =>
    ui.col({ w: "full", gap: 2 }, [
      ui.text(`${line.bot ? nameOf(line.bot) : I18n.T("kanban.you")} · ${I18n.Date(line.at, "monthDayTime")}`, {
        size: 11,
        lineHeight: 14,
        color: "text-faint",
      }),
      note(line.kind === "comment" ? line.text : I18n.T(`kanban.log.${line.kind}`, { name: nameOf(line.text) })),
    ])

  titled(ctx, () => ctx.AddDialog({
    id: "card",
    title: I18n.T("kanban.title"),
    size: "large",
    render: (view) =>
      view.Memo("card", version(), () => {
        const item = card()
        if (!item) return ui.col({ w: "full" }, [header(I18n.T("kanban.title"))])
        const column = columnOf(item, item.session ? sessions.get(item.session) : undefined, System.Now(), bots.list())
        return ui.col({ w: "full", h: "full" }, [
          header(item.title),
          body([
            ui.text([I18n.T(`kanban.column.${column}`), nameOf(item.bot), startsWhen(I18n, item, cards.get())].filter(Boolean).join(" · "), {
              size: 11,
              lineHeight: 16,
              color: "text-faint",
              wrap: true,
            }),
            item.description ? note(item.description) : null,
            ui.divider({ color: "border-weak" }),
            ...item.log.map(entry),
            column === "needs" && item.said
              ? ui.col({ w: "full", gap: 2 }, [
                  ui.text(nameOf(item.bot), { size: 11, lineHeight: 14, color: "text-faint" }),
                  note(item.said),
                ])
              : null,
            fields.field(I18n.T("kanban.comment"), comment, { key: "comment", multiline: true, minH: 56 }),
          ]),
          footer([
            ui.button({ text: I18n.T("common.delete"), variant: "danger", onPress: view.Handler(() => remove(item)) }),
            ui.box({ grow: 1 }),
            ui.button({
              text: I18n.T("common.edit"),
              variant: "ghost",
              onPress: view.Handler(() => {
                Dialog.Close()
                edit(item)
              }),
            }),
            item.session
              ? ui.button({
                  text: I18n.T("kanban.open"),
                  variant: "neutral",
                  onPress: view.Handler(() => {
                    Dialog.Close()
                    void Tabs.Open({ sessionId: item.session! })
                  }),
                })
              : null,
            ui.button({
              text: I18n.T("kanban.send"),
              variant: "contrast",
              disabled: busy || !comment.Text().trim(),
              onPress: view.Handler(send),
            }),
          ]),
        ])
      }),
  }))

  const when = () => triggerOf({ ...emptySchedule(), kind: "once", once: date.Text() })
  const ready = () => !!title.Text().trim() && !!bot && (!date.Text().trim() || !!when())
  const started = () => !!(card()?.session || card()?.done)

  async function save() {
    if (busy || !ready()) return
    busy = true
    changed.Fire()
    const answer = await bots.call("saveCard", {
      ...(shown ? { id: shown } : {}),
      title: title.Text(),
      description: description.Text(),
      bot,
      ...(date.Text().trim() ? { at: date.Text() } : {}),
      ...(waitsFor ? { waitsFor } : {}),
    })
    busy = false
    changed.Fire()
    if (!answer.ok) return bots.explain(answer.error)
    Dialog.Close()
    cards.reload()
  }

  titled(ctx, () => ctx.AddDialog({
    id: "card-edit",
    title: I18n.T("kanban.new"),
    size: "large",
    render: (view) =>
      view.Memo("card-edit", version(), () => {
        const select = (key: string, label: string, value: string, options: { value: string; label: string }[], choose: (value: string) => void) =>
          fields.labelled(
            label,
            ui.select({
              key,
              label,
              value,
              options,
              onChange: view.Handler((event) => {
                choose(event.value ?? "")
                changed.Fire()
              }),
            }),
          )
        return ui.col({ w: "full", h: "full" }, [
          header(I18n.T(shown ? "kanban.edit" : "kanban.new")),
          body([
            fields.field(I18n.T("kanban.what"), title, { key: "title" }),
            fields.field(I18n.T("bot.description"), description, { key: "description", multiline: true, minH: 56 }),
            select("bot", I18n.T("session.bot"), bot, usable().map((other) => ({ value: other.id, label: other.name })), (value) => (bot = value)),
            started() ? null : fields.field(I18n.T("kanban.date"), date, { key: "date" }),
            started()
              ? null
              : select(
                  "waits",
                  I18n.T("kanban.after"),
                  waitsFor,
                  [
                    { value: "", label: I18n.T("kanban.after.none") },
                    ...cards
                      .get()
                      // One that already waits for this one would leave both waiting.
                      .filter((other) => other.id !== shown && !(shown && waitsOn(other, shown, cards.get())))
                      .filter((other) => !other.done || other.id === waitsFor)
                      .map((other) => ({ value: other.id, label: other.title })),
                  ],
                  (value) => (waitsFor = value),
                ),
          ]),
          footer([
            ui.button({ text: I18n.T("common.cancel"), variant: "ghost", onPress: view.Handler(() => Dialog.Close()) }),
            ui.button({
              text: I18n.T(shown ? "common.save" : "action.create"),
              variant: "contrast",
              disabled: busy || !ready(),
              onPress: view.Handler(save),
            }),
          ]),
        ])
      }),
  }))

  function edit(item?: Card) {
    shown = item?.id
    bot = item?.bot ?? usable()[0]?.id ?? ""
    waitsFor = item?.waitsFor ?? ""
    busy = false
    title.SetText(item?.title ?? "")
    description.SetText(item?.description ?? "")
    date.SetText(item?.at?.replace("T", " ") ?? "")
    changed.Fire()
    Dialog.Open("card-edit")
    task.defer(() => title.Focus())
  }

  function open(item: Card) {
    shown = item.id
    busy = false
    comment.SetText("")
    changed.Fire()
    Dialog.Open("card")
  }

  return { open, create: () => edit() }
}
