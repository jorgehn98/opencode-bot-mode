// Choosing a bot's model, on a panel beside the row with the looks of the composer's:
// that one is only drawn over a chat, and no plugin piece is it.
import ui from "@opencode/ui"
import type { ModelChoice } from "../../contract/types"
import type { Bots } from "../bots/client"
import { muted } from "./layout"

interface Model {
  providerID: string
  id: string
  name: string
  variants: string[]
  /** The effort OpenCode's composer starts it on. */
  usual?: string
}

const RECENT = 3
const same = (a: ModelChoice | undefined, b: ModelChoice) => a?.providerID === b.providerID && a.id === b.id
const capital = (word: string) => word[0]!.toUpperCase() + word.slice(1)

export function createModelPanel(ctx: WindowContext, bots: Bots) {
  const I18n = ctx.GetService("I18n")
  const Models = ctx.GetService("Models")
  const Popover = ctx.GetService("Popover")
  const changed = ctx.CreateSignal()
  const search = ctx.CreateEditor()
  let models: Model[] = []
  let recent: ModelChoice[] = []
  let value: ModelChoice | undefined
  let choose: (model: ModelChoice) => void = () => {}

  const provider = (model: ModelChoice) => Models.Get(model.providerID, model.id).providerName ?? model.providerID

  function name(model: ModelChoice) {
    const known = Models.Get(model.providerID, model.id).modelName
    return `${provider(model)} / ${known ?? model.id}${model.variant ? ` ${capital(model.variant)}` : ""}`
  }

  async function load() {
    const [catalog, sessions] = [await bots.request("GET", "/api/model", undefined, bots.root()), await bots.request("GET", "/api/session?limit=100")]
    if (catalog.ok)
      models = (catalog.json.data as any[])
        .filter((model) => model.enabled !== false)
        .map((model) => {
          const variants: string[] = (model.variants ?? []).map((variant: { id: string }) => variant.id)
          const usual = model.experimental?.defaultVariant ?? variants.find((variant) => variant === "medium")
          return { providerID: model.providerID, id: model.id, name: model.name, variants, usual }
        })
        .sort((a, b) => provider(a).localeCompare(provider(b)) || a.name.localeCompare(b.name))
    // The ones the latest sessions ran on: OpenCode gives a plugin neither its recent ones nor its favourites.
    if (sessions.ok)
      recent = (sessions.json.data as any[])
        .sort((a, b) => b.time.updated - a.time.updated)
        .flatMap((session) => (session.model ? [{ providerID: session.model.providerID, id: session.model.id }] : []))
        .filter((model, i, all) => all.findIndex((other) => same(other, model)) === i)
    changed.Fire()
  }

  function take(model: ModelChoice) {
    value = model
    choose(model)
    changed.Fire()
    // The keyboard stays in the search, as on the composer's.
    task.defer(() => search.Focus())
  }

  function option(view: View, key: string, label: string, selected: boolean, press: () => void, children: (UiNode | null)[]) {
    return ui.option(
      { key, label, selected, direction: "row", w: "full", h: 30, px: 8, gap: 6, align: "center", radius: 6, fill: selected ? "surface-press" : undefined, hover: "surface-hover", focusable: true, onPress: view.Handler(press) },
      children,
    )
  }

  function row(view: View, model: Model, group: "recent" | "all") {
    const selected = same(value, model)
    // The effort carries over to a model that has it. What the row shows is what a press keeps.
    const effort = value?.variant && model.variants.includes(value.variant) ? value.variant : model.usual
    return option(
      view,
      `${group}-${model.providerID}-${model.id}`,
      `${model.name}, ${provider(model)}`,
      selected && group === "all",
      () => take({ providerID: model.providerID, id: model.id, ...(effort ? { variant: effort } : {}) }),
      [
        ui.text(model.name, { size: 13, lineHeight: 20, color: "text-strong", truncate: true, shrink: true, minW: 0 }),
        effort ? ui.text(capital(effort), { size: 13, lineHeight: 20, color: "text-muted" }) : null,
        group === "recent" ? ui.text(`·  ${provider(model)}`, { size: 13, lineHeight: 20, color: "text-weak" }) : null,
      ],
    )
  }

  const title = (text: string) =>
    ui.row({ key: `title-${text}`, h: 26, px: 8, align: "center" }, [ui.text(text, { size: 12, weight: 530, lineHeight: 16, color: "text-muted" })])

  search.KeyPressed.Connect((pressed) => pressed === "Escape" && Popover.Close())

  ctx.AddPopover({
    id: "model",
    width: 360,
    render: (view) => {
      const version = `${changed.Version()}:${search.Version()}`
      return view.Memo("model", version, () => {
        const needle = search.Text().trim().toLocaleLowerCase()
        const found = models.filter((model) => `${provider(model)} ${model.name} ${model.id}`.toLocaleLowerCase().includes(needle))
        const lately = needle ? [] : recent.flatMap((used) => models.filter((model) => same(used, model))).slice(0, RECENT)
        const chosen = models.find((model) => same(value, model))
        const entries: UiNode[] = []
        if (lately.length) entries.push(title(I18n.T("dialog.model.recent")), ...lately.map((model) => row(view, model, "recent")))
        found.forEach((model, i) => {
          if (found[i - 1]?.providerID !== model.providerID) entries.push(title(provider(model)))
          entries.push(row(view, model, "all"))
        })
        // Raised: what a page raises over Settings' menu would otherwise go over this panel.
        return ui.frame({ direction: "col", w: 360, radius: 8, fill: "surface-1", border: "border-weak", borderWidth: 0.5, shadow: "floating", raise: true }, [
          ui.col({ w: "full", pad: 6 }, [
            ui.field({
              editor: search,
              label: I18n.T("dialog.model.search.placeholder"),
              placeholder: I18n.T("dialog.model.search.placeholder"),
              focusDown: "models",
              keys: ["Escape"],
              w: "full",
            }),
          ]),
          ui.listbox(
            { key: "models", w: "full", maxH: 300, scrollY: true, px: 6, pb: 6, focusGroup: true },
            entries.length ? entries : [muted(I18n.T("settings.search.none.models"))],
          ),
          chosen?.variants.length
            ? ui.col({ w: "full" }, [
                ui.divider({ color: "border-weak" }),
                ui.row(
                  { w: "full", pad: 4, gap: 4 },
                  chosen.variants.map((variant) =>
                    ui.row(
                      {
                        key: variant,
                        grow: 1,
                        h: 24,
                        radius: 6,
                        center: true,
                        role: "button",
                        label: capital(variant),
                        focusable: true,
                        fill: value!.variant === variant ? "surface-press" : undefined,
                        hover: value!.variant === variant ? "surface-press" : "surface-hover",
                        onPress: view.Handler(() => take({ providerID: chosen.providerID, id: chosen.id, variant })),
                      },
                      [ui.text(capital(variant), { size: 12, lineHeight: 16, color: value!.variant === variant ? "text-strong" : "text-muted" })],
                    ),
                  ),
                ),
              ])
            : null,
        ])
      })
    },
  })

  /** Opens beside the element of key `anchor`. Every press counts at once. */
  function open(anchor: string, spec: { value: ModelChoice | undefined; choose: typeof choose }) {
    value = spec.value
    choose = spec.choose
    search.SetText("")
    changed.Fire()
    Popover.Open({ id: "model", anchorKey: anchor, triggerKey: anchor, gap: 4 })
    task.spawn(load)
    task.defer(() => search.Focus())
  }

  return { open, name }
}
