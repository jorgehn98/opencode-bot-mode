// The right-click menu of Bots mode: OpenCode's looks in a popover of the plugin. OpenCode's own menu goes
// under what a slot raises, so it could not be seen over the bots' pages.
import ui from "@opencode/ui"

export type MenuAt = { x: number; y: number } | { anchor: string }

export function createMenu(ctx: WindowContext) {
  const Popover = ctx.GetService("Popover")
  const picked = ctx.CreateSignal<[string | undefined]>()
  const changed = ctx.CreateSignal()
  let label = ""
  let items: MenuEntry[] = []
  /** The highlighted one, by the pointer or the arrows. Kept here: a focus ring is drawn under what is raised. */
  let lit = -1
  /** No plugin is told that its popover closed: it is looked at while it is open. */
  let watch: ReturnType<typeof task.delay> | undefined

  function look() {
    watch = undefined
    if (Popover.IsOpen("menu")) watch = task.delay(0.1, look)
    else picked.Fire(undefined)
  }

  function light(index: number) {
    lit = index
    changed.Fire()
  }

  function pick(item: MenuEntry | undefined) {
    if (!item) return
    watch?.cancel()
    Popover.Close()
    picked.Fire(item.id)
  }

  /** The arrows go round, past the separators. */
  function move(step: 1 | -1) {
    let next = lit < 0 && step < 0 ? 0 : lit
    do next = (next + step + items.length) % items.length
    while (items[next]!.kind === "separator")
    light(next)
  }

  ctx.AddPopover({
    id: "menu",
    render: (view) => {
      changed.Version()
      return ui.frame(
        {
          direction: "col",
          role: "list",
          label,
          minW: 160,
          pad: 2,
          radius: 6,
          fill: "surface-1",
          shadow: "floating",
          // A popover is not above what a slot raises unless it is raised too.
          raise: true,
          focusable: true,
          keys: ["ArrowUp", "ArrowDown", "Enter"],
          onKey: view.Handler((event) => {
            if (event.keyName === "Enter") pick(items[lit])
            else move(event.keyName === "ArrowUp" ? -1 : 1)
          }),
        },
        items.map((item, index) =>
          item.kind === "separator"
            ? ui.divider({ my: 2, color: "border-weak" })
            : ui.row(
                {
                  key: item.id,
                  h: 28,
                  pl: 12,
                  pr: 12,
                  radius: 4,
                  align: "center",
                  fill: index === lit ? "surface-hover" : undefined,
                  role: "listitem",
                  label: item.title,
                  onPress: view.Handler(() => pick(item)),
                  onHover: view.Handler((event) => {
                    if (event.entered) light(index)
                    else if (lit === index) light(-1)
                  }),
                },
                [ui.text(item.title!, { size: 13, weight: 440, lineHeight: 16, color: item.danger ? "status-danger" : "text-strong" })],
              ),
        ),
      )
    },
  })

  /** As `Menu.OpenAsync`: the id of what is picked, or nothing once closed. At a point, or under a button's key. */
  return async function menu(spec: MenuAt & { label: string; items: MenuEntry[] }) {
    watch?.cancel()
    picked.Fire(undefined)
    label = spec.label
    items = spec.items
    lit = -1
    changed.Fire()
    // Under a button, as OpenCode places the menu of one: by its end, 6 away.
    if ("anchor" in spec) Popover.Open({ id: "menu", anchorKey: spec.anchor, triggerKey: spec.anchor, align: "end", gap: 6 })
    else Popover.Open({ id: "menu", x: spec.x, y: spec.y, gap: 0 })
    watch = task.delay(0.1, look)
    return await picked.Wait()
  }
}

export type OpenMenu = ReturnType<typeof createMenu>
