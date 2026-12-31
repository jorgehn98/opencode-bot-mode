// Which of the Bots mode's own pages the main area shows. OpenCode has no pages for plugins: all four
// are drawn where Home is.
export type SectionName = "home" | "automations" | "kanban" | "inbox"

export function createSection(ctx: WindowContext) {
  const App = ctx.GetService("App")
  const Commands = ctx.GetService("Commands")
  const changed = ctx.CreateSignal()
  let current: SectionName = "home"

  function set(next: SectionName) {
    if (next === current) return
    current = next
    changed.Fire()
  }
  App.RouteChanged.Connect((route) => {
    if (route.kind !== "home") set("home")
  })

  return {
    changed,
    current: () => current,
    open(next: SectionName) {
      set(next)
      if (App.Route().kind !== "home") void Commands.Run("home")
    },
  }
}

export type Section = ReturnType<typeof createSection>

/** A page drawn where Home is: a column on the left, if it has one, and the rest. */
export interface Page {
  /** Everything its render reads. */
  version(): string
  /** It takes the panel from edge to edge, without Home's margins, and has no column of Home's. */
  full?: boolean
  /** Its color at the panel's top left, when it is full. */
  corner?(): Color
  render(view: View): [UiNode | null, UiNode]
}
