// The chosen automation, as OpenCode's: its controls, what it does, what it last gave and its details, in two
// columns when they fit.
import ui from "@opencode/ui"
import type { BotSummary } from "../../contract/types"
import type { Project } from "../bots/client"
import { tile } from "../bots/tile"
import { BLEED } from "../native"
import { bodyOf, opensSession, type Automation } from "./api"
import { relativeLabel, timeSpan, triggerLabel } from "./labels"
import { failing, glyph } from "./list"
import { past, quieter, rule } from "./parts"

export interface DetailProps {
  width: number
  /** Under the list instead of beside it, so it reaches both edges of the panel. */
  stacked: boolean
  item: Automation
  bot: BotSummary
  project?: Project
  /** What was copied last, until it is forgotten. */
  copied?: string
  copy(key: string, text: string): void
  act(verb: "pause" | "resume" | "run"): void
  edit(): void
  remove(): void
}

export function detailPane(view: View, ctx: WindowContext, props: DetailProps) {
  const I18n = ctx.GetService("I18n")
  const Sessions = ctx.GetService("Sessions")
  const Tabs = ctx.GetService("Tabs")
  const System = ctx.GetService("System")
  const { item, width } = props
  const { action } = item
  const beside = width >= 720
  const edges = props.stacked ? "both" : "right"

  const text = (words: string, color: Color = "text-muted", more: object = {}) => ui.text(words, { size: 13, weight: 440, lineHeight: 20, color, ...more })
  const meta = (words: string, color: Color = "text-muted") => ui.text(words, { size: 12, weight: 440, lineHeight: 20, color })
  const title = (words: string, color: Color = "text-chrome") => text(words, color, { weight: 530 })
  const when = (at: number) => I18n.Date(at, "dateTime")
  const ago = (at: number) => relativeLabel(I18n, at, System.Now())
  const dot = (fill: Color) => ui.box({ w: 6, h: 6, radius: 3, fill })

  function status() {
    if (item.running) return ui.row({ gap: 6, align: "center" }, [ui.loader({ size: 12 }), text(I18n.T("automations.status.running"), "text-chrome")])
    const pill = (fill: Color, words: string) => ui.row({ gap: 6, align: "center" }, [dot(fill), text(words, fill)])
    if (failing(item)) return pill("status-danger", I18n.T("automations.note.failed"))
    if (item.status === "active" && item.trigger.type === "event") return pill("status-success", I18n.T("automations.note.live"))
    const key = item.status === "done" && item.lastOutcome === "expired" ? "expired" : item.status
    return text(I18n.T(`automations.status.${key}`), item.status === "active" ? "text-chrome" : "text-muted")
  }

  function trigger() {
    const [before, time, after] = timeSpan(item.trigger.type, triggerLabel(I18n, item.trigger, item.nextDueAt))
    return ui.row({ align: "center" }, [before ? text(before) : null, time ? text(time, "text-chrome") : null, after ? text(after) : null])
  }

  const button = (key: string, label: string, variant: ButtonVariant, run: () => void) =>
    ui.button({ key, text: I18n.T(label), size: "small", variant, onPress: view.Handler(run) })

  function header() {
    const heading = ui.col({ grow: 1, shrink: true, minW: 0, gap: 4 }, [
      ui.text(item.name, { role: "heading", size: 15, weight: 560, lineHeight: 20, color: "text-chrome", truncate: true }),
      ui.row({ w: "full", gap: 8, align: "center", wrap: true }, [
        status(),
        text("·", "text-faint"),
        trigger(),
        text("·", "text-faint"),
        text(props.bot.name),
      ]),
    ])
    const actions = ui.row({ gap: 8, align: "center", wrap: true }, [
      item.status !== "active" || item.trigger.type === "event"
        ? null
        : item.running
          ? ui.button({ key: "run", text: I18n.T("automations.action.running"), size: "small", variant: "neutral", loading: true })
          : button("run", "automations.action.runNow", "neutral", () => props.act("run")),
      item.status === "done"
        ? null
        : item.status === "paused"
          ? button("resume", "automations.action.resume", "neutral", () => props.act("resume"))
          : button("pause", "automations.action.pause", "neutral", () => props.act("pause")),
      button("edit", "common.edit", "neutral", props.edit),
      button("delete", "automations.delete.button", "danger", props.remove),
    ])
    const stacked = width < 490
    return ui.col({ key: "header", w: "full", shrink: false }, [
      stacked
        ? ui.col({ w: "full", px: 18, py: 10, gap: 10 }, [heading, actions])
        : ui.row({ w: "full", minH: 64, px: 18, py: 10, gap: 12, align: "center" }, [heading, actions]),
      rule("under-header", edges),
    ])
  }

  const copy = (key: string, value: string) => {
    const done = props.copied === key
    const label = I18n.T(done ? "automations.copied" : "automations.copy")
    return ui.iconButton({ icon: done ? "check" : "copy", size: "small", variant: "ghost-muted", label, help: label, onPress: view.Handler(() => props.copy(key, value)) })
  }

  /** `value` is what its button copies. */
  const section = (key: string, icon: IconName, name: string, value: string, children: (UiNode | null)[]) =>
    ui.col({ key, w: "full", shrink: false, px: 18, pt: 16, pb: 22 }, [
      ui.row({ w: "full", gap: 8, align: "center" }, [
        ui.icon(icon, { size: 16, color: "icon-weak" }),
        ui.col({ grow: 1, shrink: true, minW: 0 }, [title(name)]),
        value ? copy(`${item.id}:${key}`, value) : null,
      ]),
      ...children,
    ])

  const body = (value: string, more: object, color: Color) =>
    ui.col({ w: "full", mt: 12 }, [ui.text(value, { size: 12, lineHeight: 20, color, wrap: true, selectable: true, ...more })])

  function does() {
    const words = (value: string) => text(value, "text-muted", { wrap: true, shrink: true, minW: 0 })
    if (action.type === "shell") return words(I18n.T("automations.do.shell"))
    if (action.type === "code") {
      if (opensSession(action)) return words(I18n.T("automations.do.session"))
      // OpenCode draws `send` as a chip where its sentence names it.
      const [before = "", after = ""] = I18n.T("automations.do.code", { token: "\n" }).split("\n")
      return ui.row({ w: "full", gap: 4, align: "center" }, [
        words(before.trimEnd()),
        ui.frame({ direction: "row", shrink: false, px: 4, py: 1, radius: 4, fill: "surface-1", border: "border-base", borderWidth: 0.5 }, [
          ui.text("send", { size: 11.5, lineHeight: 16, mono: true, color: "text-chrome" }),
        ]),
        after ? words(after.trimStart()) : null,
      ])
    }
    if (!action.to?.session) return words(I18n.T("automations.do.subagent", { agent: action.to?.subagent ?? "" }))
    return words(I18n.T("automations.do.prompt", { session: Sessions.Get(action.to.session)?.title || I18n.T("automations.session.unknown") }))
  }

  // What the user wrote for a new session is stored as a script, and shown as what they wrote.
  const written = action.type === "prompt" || opensSession(action)
  const source =
    action.type === "code" && !written
      ? ui.col({ w: "full", mt: 12 }, [ui.code({ content: action.code, language: "javascript", wrap: true, lineNumbers: true })])
      : body(bodyOf(action), { size: 13, mono: action.type === "shell" }, "text-chrome")
  const definition = section("action", glyph(item), I18n.T("automations.action"), bodyOf(action), [does(), source])

  function output() {
    const last = item.lastOutput ?? ""
    if (failing(item))
      return ui.col({ key: "failure", w: "full", shrink: false, px: 18, py: 16, gap: 12, role: "alert" }, [
        ui.col({ w: "full", gap: 6 }, [
          ui.row({ w: "full", gap: 6, align: "center", wrap: true }, [
            title(I18n.T(item.status === "paused" ? "automations.status.failed" : "automations.lastRunFailed"), "status-danger"),
            item.lastRunAt ? text(`· ${ago(item.lastRunAt)}`) : null,
          ]),
          last ? ui.col({ w: "full", maxH: 128, scrollY: true }, [ui.text(last, { size: 12, lineHeight: 20, mono: true, color: "text-muted", wrap: true, selectable: true })]) : null,
        ]),
        item.status === "paused" ? ui.row({}, [button("failure-resume", "automations.action.resume", "neutral", () => props.act("resume"))]) : null,
      ])
    // A message's answer is in its session.
    if (action.type === "prompt" || !last) return null
    return section("output", "terminal", I18n.T("automations.lastOutput"), last, [
      item.lastRunAt
        ? ui.row({ w: "full", gap: 6, align: "center", wrap: true }, [meta(ago(item.lastRunAt)), meta("·", "text-faint"), meta(when(item.lastRunAt), "text-chrome")])
        : null,
      body(last, { mono: true }, "text-chrome"),
    ])
  }

  const field = (label: string, value: UiNode) => ui.col({ key: label, w: "full", gap: 1 }, [meta(label, "text-faint"), value])
  const creator = item.sessionID ? Sessions.Get(item.sessionID) : undefined
  const details = ui.col({ key: "details", w: "full", shrink: false, pad: 18, gap: 12 }, [
    title(I18n.T("plugin.browser.review.details")),
    item.status === "active" && item.nextDueAt
      ? field(I18n.T("automations.nextRunLabel"), ui.row({ w: "full", gap: 4, align: "center", wrap: true }, [meta(ago(item.nextDueAt)), meta("·", "text-faint"), meta(when(item.nextDueAt), "text-chrome")]))
      : null,
    // Where OpenCode names the folder.
    field(I18n.T("session.bot"), ui.row({ gap: 6, align: "center" }, [tile(props.bot, props.project), meta(props.bot.name)])),
    creator
      ? field(
          I18n.T("automations.creator"),
          ui.row({}, [
            ui.frame(
              { direction: "row", h: 20, gap: 2, align: "center", radius: 4, hover: "surface-hover", press: "surface-press", role: "button", label: creator.title || I18n.T("session.untitled"), focusable: true, onPress: view.Handler(() => void Tabs.Open({ sessionId: creator.id })) },
              [
                ui.text(creator.title || I18n.T("session.untitled"), { size: 12, weight: 530, lineHeight: 20, color: "text-chrome", truncate: true, shrink: true, minW: 0 }),
                ui.icon("outline-arrow-up-right", { size: 14, color: "icon-weak" }),
              ],
            ),
          ]),
        )
      : null,
  ])

  const gave = output()
  const result = [gave, gave ? rule("under-output", edges) : null, details]
  // As wide as the column and what is past it, or the lines that go on would be cut.
  const left = props.stacked ? BLEED : 0
  if (!beside)
    return ui.col({ key: item.id, w: left + width + BLEED, ml: -left, pl: left, mr: -BLEED, pr: BLEED, h: "full", shrink: false, scrollY: true, role: "group", label: item.name }, [header(), definition, rule("under-action", edges), ...result])
  const fill = quieter(ctx.GetService("Theme"))
  return ui.col({ key: item.id, w: "full", h: "full", role: "group", label: item.name }, [
    header(),
    ui.row({ key: "columns", w: "full", grow: 1, shrink: true, minH: 0, align: "stretch" }, [
      ui.col({ w: 0, grow: width >= 1200 ? 1.55 : 1.32, shrink: true, minW: 0, scrollY: true }, [definition]),
      ui.box({ w: 0.5, fill: "border-base" }),
      ui.col({ w: 0, grow: 1, shrink: true, minW: 0, fill }, [
        past("right", fill),
        // What scrolls cuts what goes past it: this reaches the edge too.
        ui.col({ h: "full", mr: -BLEED, pr: BLEED, scrollY: true }, result),
      ]),
    ]),
  ])
}
