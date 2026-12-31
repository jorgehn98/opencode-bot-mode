// The icon that switches between Normal and Bots, what each mode shows, and what Normal mode must
// not show.
import ui from "@opencode/ui"
import type { Bots } from "../bots/client"

type Name = "normal" | "bots"

export function createMode(ctx: WindowContext, bots: Bots) {
  const Sessions = ctx.GetService("Sessions")
  const I18n = ctx.GetService("I18n")
  const App = ctx.GetService("App")
  const Commands = ctx.GetService("Commands")
  const Layout = ctx.GetService("Layout")
  const Composer = ctx.GetService("Composer")
  const stored = ctx.GetService("Store").Value<string>("mode", "normal")
  /** The last folder seen outside the bots' folder. */
  const folder = ctx.GetService("Store").Value<string>("folder", "")
  const changed = ctx.CreateSignal()
  let current = stored.Get() as Name
  I18n.Changed.Connect(() => changed.Fire())

  // Bot chats are listed by the bots, not among the normal sessions.
  // Only when it changes: a chat changes many times while the model writes. A chat the user moves out
  // of its bot's folder is a normal session again.
  const hidden = new Set<string>()
  const hide = (id: string, directory: string | undefined) => {
    const owned = bots.owns(directory)
    if (owned === hidden.has(id)) return
    if (owned) {
      hidden.add(id)
      Sessions.SetOwner(id, { hideFromList: true })
    } else {
      hidden.delete(id)
      Sessions.SetOwner(id)
    }
  }
  const hideAll = () => Sessions.List().forEach((session) => hide(session.id, session.directory))
  Sessions.Changed.Connect((session) => hide(session.id, session.directory))
  // A session made elsewhere reaches the list without ever changing.
  ctx.GetService("Server").OnEvent<{ sessionID: string; location?: { directory: string } }>("session.created").Connect(
    (event) => hide(event.data.sessionID, event.data.location?.directory),
  )

  function show(next: Name) {
    if (next === current) return
    current = next
    stored.Set(current)
    changed.Fire()
    if (current === "bots") task.spawn(bots.reload)
  }

  const directoryOf = (route: RouteInfo) => route.directory ?? (route.sessionId ? Sessions.Get(route.sessionId)?.directory : undefined)
  const outsideBots = (directory: string) => directory !== bots.root() && !directory.startsWith(`${bots.root()}/`)

  /**
   * OpenCode's "New session" picks the last project used, which may be a bot's. In Normal mode that draft
   * moves to the last folder of the user's own, or to the project of theirs used last.
   */
  async function leaveBot() {
    let to = folder.Get()
    if (!to) {
      const response = await bots.request("GET", "/api/project")
      const theirs = response.ok
        ? (response.json as { canonical: string; time: { active?: number } }[]).filter(
            (project) => project.canonical !== "/" && outsideBots(project.canonical),
          )
        : []
      to = theirs.sort((a, b) => (b.time.active ?? 0) - (a.time.active ?? 0))[0]?.canonical ?? ""
    }
    if (to) Layout.NewDraft(to)
    else Commands.Run("home")
  }

  /** The mode a route belongs to; Home and Settings belong to both. */
  function modeOf(route: RouteInfo): Name | undefined {
    if (route.kind !== "session" && route.kind !== "draft") return undefined
    const directory = directoryOf(route)
    return directory ? (bots.owns(directory) ? "bots" : "normal") : undefined
  }

  let shownRoute: string | undefined

  /** A session belongs to one mode, so opening it, from the search say, goes to that mode. */
  function follow(route: RouteInfo) {
    // Until the bots are known, nothing can be told apart: the route is looked at again then.
    if (!bots.list()) return
    // Only what is opened: the chat in front being moved elsewhere does not change the mode.
    const key = `${route.kind}:${route.sessionId ?? route.directory ?? ""}`
    if (key === shownRoute) return
    shownRoute = key
    const there = modeOf(route)
    // One with something typed is the user's: it opens where it is.
    if (current === "normal" && there === "bots" && route.kind === "draft" && Composer.IsEmpty()) return void task.spawn(leaveBot)
    const directory = directoryOf(route)
    if (there === "normal" && directory && outsideBots(directory)) folder.Set(directory)
    // A normal draft is what OpenCode falls back to when a bot's tab closes: it does not leave Bots.
    if (there && !(route.kind === "draft" && there === "normal")) show(there)
  }
  App.RouteChanged.Connect(follow)

  bots.changed.Connect(() => {
    hideAll()
    follow(App.Route())
  })

  /** The user's own switch: neither mode keeps the other's chat in front. */
  function choose(next: Name) {
    show(next)
    const there = modeOf(App.Route())
    if (there && there !== next) Commands.Run("home")
  }

  ctx.AddSlot({
    id: "mode",
    at: "sidebar.header",
    render: (view) =>
      view.Memo("mode", changed.Version(), () => {
        // The icon is the mode in front; the name says what pressing it does.
        const next: Name = current === "bots" ? "normal" : "bots"
        const name = I18n.T(next === "bots" ? "mode.toBots" : "mode.toNormal")
        return ui.iconButton({
          icon: current === "bots" ? "bots" : "speech-bubble",
          w: 28,
          h: 28,
          variant: "ghost-muted",
          label: name,
          help: name,
          onPress: view.Handler(() => choose(next)),
        })
      }),
  })

  return { changed, isBots: () => current === "bots" }
}

export type Mode = ReturnType<typeof createMode>
