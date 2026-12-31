// A new session of a bot starts on the model and effort chosen for it. Left alone, OpenCode puts the
// user's agent model, or the effort last used for that model, over what the bot's folder says.
import type { ModelChoice } from "../../contract/types"
import type { Bots } from "../bots/client"
import type { Mode } from "../mode/mode"

export function startOnBotModel(ctx: WindowContext, bots: Bots, mode: Mode) {
  const App = ctx.GetService("App")
  const Composer = ctx.GetService("Composer")
  const Tabs = ctx.GetService("Tabs")
  // The folder each draft of this window started in, by tab: what the user then picks there stays. Those
  // already here when the window or the plugin starts, started before.
  const started = new Map(Tabs.List().flatMap((tab) => (tab.kind === "draft" ? [[tab.id, tab.directory] as const] : [])))

  /** False if the composer of the draft could not be written to at all. */
  async function put(draft: string, directory: string | undefined, model: ModelChoice) {
    const taken = () => {
      const now = Composer.Model()
      return now?.providerId === model.providerID && now.modelId === model.id && (!model.variant || now.variant === model.variant)
    }
    let writes = 0
    // The composer of a draft just opened takes a moment to have its models.
    for (let tries = 0; tries < 40 && writes < 3; tries++) {
      await task.wait(0.1)
      // Another tab in front, of the same folder too, is not to be written to.
      if (!Tabs.List().some((tab) => tab.active && tab.id === draft && tab.directory === directory)) break
      if (Composer.Directory() !== directory || !Composer.Model()) continue
      // Writing what is already there would still count as the user picking it.
      if (taken()) return true
      Composer.SetModel(model.providerID, model.id, model.variant)
      writes++
    }
    return writes > 0
  }

  async function start() {
    const tab = bots.list() && Tabs.List().find((tab) => tab.active && tab.kind === "draft")
    if (!tab) return
    const before = started.get(tab.id)
    // In Normal, a bot's draft is on its way to Bots: it starts once there.
    if (before === tab.directory || (!mode.isBots() && bots.owns(tab.directory))) return
    started.set(tab.id, tab.directory)
    const chosen = mode.isBots() ? bots.at(tab.directory)?.model : undefined
    // With none of its own, only another bot's model left in it is undone.
    const model = chosen ?? (bots.at(before)?.model ? await bots.defaultModel() : undefined)
    if (!model || (await put(tab.id, tab.directory, model)) || started.get(tab.id) !== tab.directory) return
    if (before === undefined) started.delete(tab.id)
    else started.set(tab.id, before)
  }

  const look = () => task.spawn(start)
  App.RouteChanged.Connect(look)
  Tabs.Changed.Connect(look)
  bots.changed.Connect(look)
}
