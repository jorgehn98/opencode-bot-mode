// What the interface knows about bots: asked to the server part, never read from disk.
import { colorOf } from "./tile"
import type { BotError, BotSummary, CommonSettings, GroupSummary, Methods, ModelChoice } from "../../contract/types"

export type Answer<K extends keyof Methods> =
  | { ok: true; value: Methods[K]["output"] }
  | { ok: false; error: BotError | "unavailable" }

/** What the plugin reads and writes of one of OpenCode's projects. */
export interface Project {
  id: string
  canonical: string
  name?: string
  icon?: { url?: string; override?: string; color?: string }
  /** The image of its icon, as the window holds it. */
  image?: ImageId
}

/** Three times the largest it is drawn. Whole, a few icons go over what OpenCode keeps, and it drops some. An SVG is never made smaller. */
const ICON = 96

export function createBots(ctx: WindowContext) {
  const Server = ctx.GetService("Server")
  const I18n = ctx.GetService("I18n")
  const Toast = ctx.GetService("Toast")
  const Images = ctx.GetService("Images")
  const changed = ctx.CreateSignal()
  let root = ""
  let home = ""
  let list: BotSummary[] | undefined
  let groups: GroupSummary[] = []
  let common: CommonSettings = { compaction: 60, review: false, rules: "" }
  let failed = false
  let projects: Project[] = []
  let shownProjects = ""
  let attempt = 0
  let latest: Promise<void> | undefined
  /** The last save on its way to each bot, group or to what they all share. */
  const saving = new Map<string, Promise<unknown>>()

  /** Saves of the same thing go one after another: two on their way at once could end the other way round. */
  function call<K extends keyof Methods>(method: K, input: Methods[K]["input"]): Promise<Answer<K>> {
    if (method !== "update" && method !== "group" && method !== "common") return send(method, input)
    const key = `${method} ${(input as { id?: string }).id ?? ""}`
    const next = Promise.resolve(saving.get(key))
      .catch(() => {})
      .then(() => send(method, input))
    saving.set(key, next)
    return next
  }

  async function send<K extends keyof Methods>(method: K, input: Methods[K]["input"]): Promise<Answer<K>> {
    // The server part may still be loading in a folder opened this instant; that answer is brief.
    for (let tries = 0; ; tries++) {
      const response = await Server.RpcAsync("bot-mode", method, input)
      if (response.ok) return { ok: true, value: response.json.output }
      const type = response.json?.type
      if (type === "rpc.unavailable" && tries < 8) {
        await task.wait(0.5)
        continue
      }
      const known = ["invalid", "name_taken", "broken", "missing"]
      return { ok: false, error: known.includes(type) ? type : "unavailable" }
    }
  }

  /** Done once the newest reading is in, also for whoever asked for one that was overtaken. */
  const reload = (): Promise<void> => (latest = read())

  async function read(): Promise<void> {
    const current = ++attempt
    const answer = await call("list", {})
    if (current !== attempt) return latest
    failed = !answer.ok
    if (answer.ok) {
      root = answer.value.root
      home = answer.value.home
      list = answer.value.bots
      common = answer.value.common
      groups = answer.value.groups
    }
    changed.Fire()
    if (!answer.ok) return
    task.spawn(loadProjects)
  }

  /** With the effort OpenCode's composer would start it on. */
  async function defaultModel(): Promise<ModelChoice | undefined> {
    const response = await request("GET", "/api/model/default", undefined, root)
    const chosen = response.ok ? response.json.data : undefined
    if (!chosen) return
    const variant = chosen.experimental?.defaultVariant ?? chosen.variants?.find((v: { id: string }) => v.id === "medium")?.id
    return { providerID: chosen.providerID, id: chosen.id, ...(variant ? { variant } : {}) }
  }

  async function loadProjects() {
    let response = await request("GET", "/api/project")
    if (!response.ok) return
    // A bot's project is there before its first session, for its draft to show: opening its folder makes it.
    const without = (list ?? []).filter((bot) => !bot.broken && !response.json.some((p: Project) => p.canonical === bot.directory))
    if (without.length) {
      await Promise.all(
        without.map((bot) => request("GET", "/api/location", undefined, bot.directory)),
      )
      response = await request("GET", "/api/project")
      if (!response.ok) return
    }
    projects = response.json
    for (const project of projects) if (owns(project.canonical)) loadImage(project)
    // OpenCode also tells when a project was merely used: only what is shown counts.
    const shown = JSON.stringify(projects.map((project) => [project.id, project.canonical, project.name, project.icon, project.image]))
    if (shown !== shownProjects) {
      shownProjects = shown
      changed.Fire()
    }
    // A bot's project carries its name, which OpenCode shows above its chats, and a colour of its own.
    for (const bot of list ?? []) {
      const project = projectAt(bot.directory)
      if (!project || bot.broken || (project.name === bot.name && project.icon?.color)) continue
      await patchProject(project, { name: bot.name, icon: { color: project.icon?.color ?? colorOf(bot.id) } })
    }
  }

  function loadImage(project: Project) {
    const source = project.icon?.override
    project.image = source ? Images.Load(source, { maxSize: ICON }) : undefined
  }

  /** How the icons stand: what is drawn once and kept has to be drawn again as each one lands. */
  function icons() {
    return projects.map((project) => {
      if (project.image === undefined) return ""
      const status = Images.State(project.image).status
      if (status !== "failed") return status
      // One OpenCode dropped to save memory says so too: asked for again, it is another. The same one is wrong,
      // and the bot keeps its letter.
      const before = project.image
      loadImage(project)
      if (project.image === before) project.image = undefined
      return project.image === undefined ? "" : Images.State(project.image).status
    })
  }

  /** The project of a folder, only if the folder is the project's own. */
  const projectAt = (directory: string) => projects.find((project) => project.canonical === directory)
  const patchProject = (project: Project, change: { name?: string; icon?: Project["icon"] }) =>
    request("PATCH", `/api/project/${Server.EncodeUri(project.id)}`, change)

  /** An image file as the icon of a bot's project; without one, the icon is its letter again. */
  async function setIcon(directory: string, path: string | undefined) {
    const image = path === undefined ? { ok: true as const, value: { url: "" } } : await call("image", { path })
    const project = projectAt(directory)
    if (!image.ok || !project) return explain(image.ok ? "unavailable" : image.error)
    if (!(await patchProject(project, { icon: { override: image.value.url } })).ok) return explain("unavailable")
    await loadProjects()
  }

  /** The colour of a bot's project, as "Edit project" saves it. */
  async function setColor(directory: string, color: string) {
    const project = projectAt(directory)
    if (!project || !(await patchProject(project, { icon: { color } })).ok) return explain("unavailable")
    await loadProjects()
  }

  /** OpenCode's own routes, for what it does itself; `directory` is the folder one of them answers for. */
  const request = (method: "GET" | "POST" | "PATCH" | "DELETE", path: string, body?: unknown, directory?: string) =>
    Server.RequestAsync(method, path, body, { directory })

  /** True for any folder that belongs to a bot. */
  const owns = (directory: string | undefined) => root !== "" && !!directory?.startsWith(`${root}/bots/`)

  const explain = (error: BotError | "unavailable") => Toast.Error(I18n.T(`error.${error}`))

  /** A call with nothing to read in its answer: says why it failed, and whether it went well. */
  async function run<K extends keyof Methods>(method: K, input: Methods[K]["input"]) {
    const answer = await call(method, input)
    if (!answer.ok) explain(answer.error)
    return answer.ok
  }

  Server.OnEvent("project.").Connect(() => task.spawn(loadProjects))
  Server.OnEvent("rpc.bot-mode.changed").Connect(() => task.spawn(reload))
  Server.Connected.Connect((connected) => connected && task.spawn(reload))
  task.spawn(reload)

  return {
    changed: { Connect: changed.Connect, Version: () => `${changed.Version()}:${icons()}` },
    call,
    run,
    request,
    explain,
    reload,
    defaultModel,
    list: () => list,
    common: () => common,
    groups: () => groups,
    root: () => root,
    home: () => home,
    failed: () => failed,
    /** The bot whose folder is `directory`. */
    at: (directory: string | undefined) => list?.find((bot) => bot.directory === directory),
    owns,
    project: projectAt,
    setIcon,
    setColor,
  }
}

export type Bots = ReturnType<typeof createBots>
