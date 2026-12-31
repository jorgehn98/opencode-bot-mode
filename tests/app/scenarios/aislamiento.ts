// What the model receives in a bot and in a normal session, without a window: of the user's, only agents
// and permissions reach a bot, also with Claude Agent and with the plugin turned off, and normal mode is
// unchanged.
import { readFileSync, writeFileSync } from "node:fs"
import { api, rpc, shell, until } from "../desktop"
import { AGENTS, DECOYS, prepareHome, put } from "../home"
import type { ModelRequest, startModel } from "../model"

function check(condition: unknown, what: string): asserts condition {
  if (!condition) throw new Error(`Expected ${what}`)
  console.log(`  ok  ${what}`)
}

export async function run({ model }: { model: ReturnType<typeof startModel> }) {
  prepareHome()
  // Claude Agent finds `claude` on PATH, as on a user's machine.
  await shell("mkdir -p /h/bin /h/proyecto && ln -s /plugin/tests/app/fixtures/claude /h/bin/claude")
  await shell("opencode service start")

  const text = (request: ModelRequest) => JSON.stringify(request)
  const carried = (seen: string) => Object.values(DECOYS).filter((decoy) => seen.includes(decoy))
  /** The turn request (not the title one) carrying `marker` as its newest user message. */
  const requestWith = (marker: string) =>
    until(`the model request for "${marker}"`, () =>
      model.requests.find((r) => r.tools?.length && JSON.stringify(r.messages.findLast((m) => m.role === "user")).includes(marker)),
    )
  async function ask(sessionID: string, marker: string) {
    await api("post", `/api/session/${sessionID}/prompt`, { text: marker })
    const request = await requestWith(marker)
    await api("post", `/api/experimental/session/${sessionID}/wait`)
    return request
  }
  const offers = (request: ModelRequest, tool: string) => request.tools!.some((t) => t.function.name === tool)
  const create = (directory: string, extra: object = {}) => api("post", "/api/session", { location: { directory }, ...extra })
  const at = (directory: string) => `location%5Bdirectory%5D=${encodeURIComponent(directory)}`
  const info = (id: string) => api("get", `/api/session/${id}`)

  console.log("normal mode")
  await until("the user's connector", async () =>
    (await api<any[]>("get", `/api/mcp?${at("/h/proyecto")}`)).some((s) => s.name === "decoy" && s.status.status === "connected"),
  )
  const normal = await create("/h/proyecto")
  const before = await ask(normal.id, "NORMAL_ANTES")
  check(carried(text(before)).length === Object.keys(DECOYS).length, `a normal session receives every global thing`)
  check(!offers(before, "websearch"), "with the user's denied permission")

  console.log("a bot")
  await rpc("common", { rules: "REGLA_COMUN" })
  await rpc("create", { name: "Marketing", description: "DESCRIPCION_MARKETING" })
  const open = async (id: string) => (await create(`/h/.config/opencode-bots/bots/${id}`)).id as string
  const chat = await open("marketing")
  put("/h/.config/opencode-bots/bots/marketing/SOUL.md", "SOUL_DE_MARKETING")
  put("/h/.config/opencode-bots/bots/marketing/MEMORY.md", "MEMORIA_DE_MARKETING")
  const identity = ["Your name is Marketing.", "DESCRIPCION_MARKETING", "SOUL_DE_MARKETING", "MEMORIA_DE_MARKETING", "REGLA_COMUN"]
  /** The user's agents do reach a bot, with what they say. */
  const foreign = (seen: string) => carried(seen).filter((decoy) => !AGENTS.includes(decoy))
  const isBot = (seen: string) => identity.every((part) => seen.includes(part)) && !foreign(seen).length
  const first = await ask(chat, "HOLA_MARKETING")
  check(isBot(text(first)), "is told who it is and receives none of the global rules and tools")
  check(AGENTS.every((decoy) => text(first).includes(decoy)), "with the user's own Build and subagents")
  check(["shell", "write"].every((tool) => offers(first, tool)) && !offers(first, "websearch"), "and the user's permissions")
  const agents = await api<any[]>("get", `/api/agent?${at("/h/.config/opencode-bots/bots/marketing")}`)
  const primary = agents.filter((a) => a.mode !== "subagent" && !a.hidden).map((a) => a.id)
  check(["build", "plan", "decoy-primary"].every((id) => primary.includes(id)), "it has the agents a normal session has")
  const names = async (kind: "command" | "reference") => (await api<any[]>("get", `/api/${kind}?${at("/h/.config/opencode-bots/bots/marketing")}`)).map((x) => x.name)
  check(![...(await names("command")), ...(await names("reference"))].some((name) => name.startsWith("decoy")), "nor the user's commands and references")

  const other = await create("/h/.config/opencode-bots/bots/marketing")
  await ask(other.id, "OTRA_SESION")
  check((await info(other.id)).metadata?.bots?.bot === "marketing", "another session records its bot")
  const title = await until("its title request", () => model.requests.find((r) => !r.tools?.length && text(r).includes("OTRA_SESION")))
  check(title.model === "titulos", "and is named by the user's title model")

  console.log("normal rules edited in the middle of a bot's chat")
  put("/h/.config/opencode/AGENTS.md", `${DECOYS.globalRules} EDITADA\n`)
  // Once a normal session has them, OpenCode has read the edit.
  let asked = 0
  await until("the edited rules", async () => text(await ask(normal.id, `RELEE_${++asked}`)).includes("EDITADA"))
  check(isBot(text(await ask(chat, "TRAS_EDITAR"))), "they do not reach the bot")
  await api("post", `/api/session/${chat}/generate`, { prompt: "POR_CIERTO" })
  check(isBot(text(await requestWith("POR_CIERTO"))), "nor a side question")
  const seen = model.requests.length
  await api("post", `/api/session/${chat}/compact`, {})
  const summary = await until("the compaction request", () =>
    model.requests.slice(seen).find((r) => /summary template|MUST summarize/.test(text(r))),
  )
  check(summary.model === "resumenes" && isBot(text(summary)), "nor the summary of the chat, written by the bot on the user's model")

  console.log("a broken bot")
  await rpc("create", { name: "Roto", description: "" })
  writeFileSync("/h/.config/opencode-bots/bots/roto/bot.json", "{ not json")
  const listed = (await rpc<{ bots: Array<{ id: string; broken?: boolean }> }>("list")).bots
  check(listed.find((bot) => bot.id === "roto")?.broken && !listed.find((bot) => bot.id === "marketing")?.broken, "does not take the others down")
  check(readFileSync("/h/.config/opencode-bots/bots/roto/bot.json", "utf8") === "{ not json", "and its file is left as it was")

  console.log("Claude Agent, which copies the instructions before any plugin sees the request")
  await until("the Claude Agent integration", async () =>
    (await api<any[]>("get", `/api/integration?${at("/h/proyecto")}`)).some((i) => i.id === "claude-agent"),
  )
  // Claude Agent is used only once connected, as its sign-in in Settings does.
  await api("post", `/api/integration/claude-agent/connect/external?${at("/h/proyecto")}`, { methodID: "claude-login" })
  await until("the fake Claude models", async () =>
    (await api<any[]>("get", `/api/model?${at("/h/proyecto")}`)).some((m) => m.providerID === "claude-agent"),
  )
  const claude = { providerID: "claude-agent", id: "fake-claude" }
  const received = () => {
    try {
      return readFileSync("/out/claude.jsonl", "utf8")
    } catch {
      return ""
    }
  }
  const byClaude = await create("/h/.config/opencode-bots/bots/marketing", { model: claude, agent: "build" })
  await api("post", `/api/session/${byClaude.id}/prompt`, { text: "HOLA_CLAUDE" })
  await api("post", `/api/experimental/session/${byClaude.id}/wait`)
  await until("claude to receive it", () => received().includes("HOLA_CLAUDE"))
  check(isBot(received()), "gets the bot's identity and none of the global rules and tools")
  check(received().split("Your name is Marketing.").length === 2, "its instructions once, not twice")

  console.log("normal mode, afterwards")
  const after = text(await ask(normal.id, "NORMAL_DESPUES"))
  check(carried(after).length === Object.keys(DECOYS).length, "a normal session still receives everything")

  console.log("`~/.config` becomes a repository, as for one who keeps their dotfiles")
  const bots = "/h/.config/opencode-bots/bots"
  const projectOf = async (bot: string) => (await api<any[]>("get", "/api/project")).find((p) => p.canonical === `${bots}/${bot}`)
  const mine = await open("marketing")
  await ask(mine, "ANTES_DEL_REPOSITORIO")
  const earlier = await projectOf("marketing")
  const icon = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg=="
  await api("patch", `/api/project/${earlier.id}`, { name: "Marketing", icon: { color: "green", override: icon } })
  // Outside its folder, the user wants to be asked.
  const own = JSON.parse(readFileSync("/h/.config/opencode/opencode.json", "utf8"))
  own.permissions.push({ action: "external_directory", resource: "*", effect: "ask" })
  put("/h/.config/opencode/opencode.json", own)
  await shell("opencode service restart")
  // While OpenCode runs: the window asks for the bots, and they are prepared before any folder is read again.
  await shell("cd /h/.config && git init -q && echo '*' > .gitignore")
  put("/h/.config/AGENTS.md", `${DECOYS.parentRules}\n`)
  await rpc("list")
  /** Sends a prompt that calls a tool, allows what is asked and answers what came of it. */
  async function call(sessionID: string, marker: string, tool: string, input: object) {
    const asked: string[] = []
    await api("post", `/api/session/${sessionID}/prompt`, { text: `${marker} DIRECT ${tool} ${JSON.stringify(input)}` })
    const answer = await until(marker, async () => {
      for (const request of await api<any[]>("get", `/api/session/${sessionID}/permission`)) {
        asked.push(request.action)
        await api("post", `/api/session/${sessionID}/permission/${request.id}/reply`, { decision: "once" })
      }
      for (const { messages } of model.requests.toReversed()) {
        const from = messages.findLastIndex((m) => m.role === "user" && JSON.stringify(m.content).includes(marker))
        const result = from < 0 ? undefined : messages.slice(from).find((m) => m.role === "tool")
        if (result) return String(result.content)
      }
    })
    await api("post", `/api/experimental/session/${sessionID}/wait`)
    return { asked, answer }
  }
  const outside = (marker: string) => ({ path: `/h/.config/otra-app/${marker}.txt`, content: "x" })
  const first_call = await call(mine, "FUERA_UNO", "write", outside("uno"))
  check(first_call.asked.includes("external_directory"), "a bot made before still asks to write outside its folder")
  const repository = async (bot: string) => (await shell(`cd ${bots}/${bot} && git rev-parse --show-toplevel && git rev-list --all --count && git remote`)).trim()
  check((await repository("marketing")) === `${bots}/marketing\n0`, "its folder is a repository of its own, with no commit nor remote")
  const kept = await projectOf("marketing")
  check(kept?.id === earlier.id && (await info(mine)).projectID === earlier.id, "with the same project and chat")
  check(kept.name === "Marketing" && kept.icon.color === "green" && kept.icon.override === icon, "and its name, colour and image")
  await call(mine, "ESCRIBE", "write", { path: `${bots}/marketing/nota.txt`, content: "AGUJA" })
  check((await call(mine, "BUSCA", "grep", { pattern: "AGUJA" })).answer.includes("nota.txt"), "it searches its folder, which the dotfiles ignore")
  const still = text(await ask(mine, "CON_REPOSITORIO"))
  check(isBot(still), "and receives nothing more than before")
  await rpc("create", { name: "Nuevo", description: "" })
  const made = await open("nuevo")
  check((await call(made, "FUERA_DOS", "write", outside("dos"))).asked.includes("external_directory"), "a new bot asks too")
  check((await repository("nuevo")) === `${bots}/nuevo\n0`, "with its own repository")
  await api("get", `/api/model?${at("/h/.config/opencode-bots")}`)
  console.log(`  (projects after the window's look at the root folder: ${(await api<any[]>("get", "/api/project")).map((p) => p.canonical).join(" ")})`)

  console.log("without the plugin")
  const config = JSON.parse(readFileSync("/h/.config/opencode/opencode.json", "utf8"))
  put("/h/.config/opencode/opencode.json", { ...config, plugins: ["/h/decoy-plugin"] })
  await shell("opencode service restart")
  for (const [sessionID, marker] of [[other.id, "SIN_PLUGIN_CHAT"], [(await create("/h/.config/opencode-bots/bots/marketing")).id, "SIN_PLUGIN_NUEVA"]]) {
    const request = text(await ask(sessionID!, marker!))
    check(
      !foreign(request).length && !request.includes("Your name is Marketing."),
      `${marker}: a bot's folder stays isolated, without its identity`,
    )
  }
}
