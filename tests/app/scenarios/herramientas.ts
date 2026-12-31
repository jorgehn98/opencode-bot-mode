// What each bot receives and may do, without a window: the three levels, permissions, a model that fails,
// Engram and deleting a bot.
import { Database } from "bun:sqlite"
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { columnOf } from "../../../gui/kanban/column"
import { api, rpc, shell, until } from "../desktop"
import { prepareHome, put } from "../home"
import type { ModelRequest, startModel } from "../model"

function check(condition: unknown, what: string): asserts condition {
  if (!condition) throw new Error(`Expected ${what}`)
  console.log(`  ok  ${what}`)
}

export async function run({ model }: { model: ReturnType<typeof startModel> }) {
  const connector = (mark: string) => ({ type: "local", command: ["bun", "/plugin/tests/app/fixtures/mcp.ts", mark], codemode: false })
  // One of the user's own has the name of one of the bots'.
  prepareHome("/plugin", { gemelo: connector("MCP_GEMELO_DEL_USUARIO") })
  const connectors: Record<string, object> = {
    engram: { type: "local", command: ["/oc/engram", "mcp"], environment: { ENGRAM_DATA_DIR: "/h/engram" } },
    propio: connector("MCP_PROPIO"),
    gemelo: connector("MCP_GEMELO_DE_BOTS"),
    // Publishes a skill, `guia:usar`.
    guia: { ...connector("MCP_GUIA"), command: ["bun", "/plugin/tests/app/fixtures/mcp.ts", "MCP_GUIA", "usar"] },
  }
  /** `~/.config/opencode-bots/opencode.json`, as the user writes it. */
  const settings = (servers: Record<string, object>) => put("/h/.config/opencode-bots/opencode.json", { mcp: { servers } })
  settings(connectors)
  const skill = (folder: string, name: string, mark: string) =>
    put(`${folder}/${name}/SKILL.md`, `---\nname: ${name}\ndescription: ${mark}\n---\nBody of ${mark}.\n`)
  // With a colon left unquoted, as many are written.
  put("/h/.config/opencode-bots/skills/comun/SKILL.md", "---\nname: comun\ndescription: Use when: SKILL_COMUN\n---\nBody of SKILL_COMUN.\n")
  skill("/h/externo", "paginas", "SKILL_PAGINAS")
  skill("/h/.config/opencode-bots/skills", "propia", "SKILL_PROPIA")
  // Of the user's, with the name of one of the bots'.
  skill("/h/.config/opencode/skills", "paginas", "SKILL_AJENA")
  // And one named as if a connector of the bots' published it.
  skill("/h/.config/opencode/skills", "guia:ajena", "SKILL_AJENA_DE_GUIA")
  const code = (id: string, mark: string) =>
    `export default { id: "${id}", async setup(ctx) { await ctx.session.hook("context", (e) => e.system.push({ type: "text", text: "${mark}" })) } }`
  const plugin = (folder: string, id: string, mark: string) => {
    put(`${folder}/package.json`, { name: id, type: "module", exports: { ".": "./index.ts" } })
    put(`${folder}/index.ts`, code(id, mark))
  }
  plugin("/h/externo/notas", "notas", "PLUGIN_NOTAS")
  // It also adds a skill, as a plugin does: from anywhere, under any name.
  put(
    "/h/externo/notas/index.ts",
    `export default { id: "notas", async setup(ctx) {
      await ctx.session.hook("context", (e) => e.system.push({ type: "text", text: "PLUGIN_NOTAS" }))
      await ctx.skill.transform((skills) => skills.add({ id: "apuntes", name: "apuntes", description: "SKILL_DEL_PLUGIN", path: "/h/externo/notas/apuntes/SKILL.md", content: "CUERPO_DEL_PLUGIN" }))
    } }`,
  )
  // Of the user's, with the name of the plugin's.
  skill("/h/.config/opencode/skills", "apuntes", "SKILL_AJENA_DE_APUNTES")
  plugin("/h/.config/opencode-bots/plugins/equipo", "equipo", "PLUGIN_EQUIPO")
  put("/h/.config/opencode-bots/plugins/suelto.ts", code("suelto", "PLUGIN_SUELTO"))
  put("/h/.config/opencode/plugins/ajeno.ts", code("ajeno", "PLUGIN_AJENO"))
  await shell("ln -s /h/externo/paginas /h/.config/opencode-bots/skills/paginas && mkdir -p /h/.config/opencode-bots/plugins && ln -s /h/externo/notas /h/.config/opencode-bots/plugins/notas && mkdir -p /h/proyecto")
  await shell("mkdir -p /h/engram")
  await shell("opencode service start")

  const text = (request: ModelRequest) => JSON.stringify(request)
  const newest = (request: ModelRequest) => JSON.stringify(request.messages.findLast((m) => m.role === "user"))
  const requestWith = (marker: string) =>
    until(`the model request for "${marker}"`, () => model.requests.find((r) => r.tools?.length && newest(r).includes(marker)))
  const wait = (sessionID: string) => api("post", `/api/experimental/session/${sessionID}/wait`)
  /** Sends a prompt and waits for its turn to end. */
  async function ask(sessionID: string, message: string) {
    await api("post", `/api/session/${sessionID}/prompt`, { text: message })
    const request = await requestWith(message.slice(0, message.indexOf(" ") + 1 || undefined))
    await wait(sessionID)
    return request
  }
  /** What came back from the call asked for under `marker`. */
  const answered = (marker: string) =>
    until(`the answer to ${marker}`, () => {
      for (const { messages } of model.requests.toReversed()) {
        const asked = messages.findLastIndex((m) => m.role === "user" && JSON.stringify(m.content).includes(marker))
        const answer = asked < 0 ? undefined : messages.slice(asked).find((m) => m.role === "tool")
        if (answer) return String(answer.content)
      }
    })

  await rpc("group", { name: "Web", rules: "REGLA_WEB" })
  await rpc("common", { rules: "REGLA_COMUN" })
  const member = async (name: string, group: string, description = "") => {
    const { id } = await rpc<{ id: string }>("create", { name, description })
    await rpc("update", { id, group })
  }
  await member("Diseño", "web")
  await rpc("create", { name: "Suelto", description: "" })
  const give = (kind: string, ref: string, add: object) => rpc("assign", { item: { kind, ref }, add })
  await give("skills", "/h/.config/opencode-bots/skills/comun", { common: true })
  await give("skills", "/h/.config/opencode-bots/skills/paginas", { groups: ["web"] })
  await give("skills", "/h/.config/opencode-bots/skills/propia", { bots: ["diseno"] })
  await give("plugins", "/h/.config/opencode-bots/plugins/notas", { bots: ["diseno"] })
  await give("plugins", "/h/.config/opencode-bots/plugins/equipo", { groups: ["web"] })
  await give("connectors", "engram", { bots: ["diseno", "suelto"] })

  const chat = async (id: string) =>
    (await api("post", "/api/session", { location: { directory: `/h/.config/opencode-bots/bots/${id}` }, title: "Charla" })).id as string
  const chats = { diseno: await chat("diseno"), suelto: await chat("suelto") }

  /** OpenCode reads a folder's new configuration a moment after it is written. */
  const skillsOf = async (bot: string) =>
    (await api<any[]>("get", `/api/skill?location%5Bdirectory%5D=%2Fh%2F.config%2Fopencode-bots%2Fbots%2F${bot}`)).map((s) => s.id).sort().join()

  console.log("what reaches each bot")
  const design = await ask(chats.diseno, "HOLA_DISENO")
  check(text(design).includes("REGLA_COMUN") && text(design).includes("REGLA_WEB"), "a bot gets the common and group rules")
  check(["SKILL_COMUN", "SKILL_PAGINAS", "SKILL_PROPIA"].every((mark) => text(design).includes(mark)), "and the skills of the three levels")
  check(text(design).includes("PLUGIN_NOTAS") && text(design).includes("PLUGIN_EQUIPO"), "and its plugin and its group's")
  check(!text(design).includes("DECOY_SKILL"), "and not the user's own skill")
  const loose = await ask(chats.suelto, "HOLA_SUELTO")
  check(text(loose).includes("SKILL_COMUN"), "another bot gets the common skill")
  check(!/SKILL_PAGINAS|SKILL_PROPIA|PLUGIN_NOTAS|PLUGIN_EQUIPO|REGLA_WEB/.test(text(loose)), "and nothing of the other's")
  const configured = (bot: string) => readFileSync(`/h/.config/opencode-bots/bots/${bot}/opencode.json`, "utf8").includes("/h/.config/opencode-bots/.opencode/plugins/equipo")
  check(configured("diseno") && !configured("suelto"), "a group's plugin is in its bots' configuration and in no other's")
  const off = (ref: string) => rpc("assign", { item: { kind: "skills", ref }, remove: { bots: ["diseno"] } })
  // Both at once, as two switches pressed in a row.
  await Promise.all([off("/h/.config/opencode-bots/skills/comun"), off("/h/.config/opencode-bots/skills/paginas")])
  await until("both inherited skills to leave", async () => (await skillsOf("diseno")) === "apuntes,propia")
  check((await skillsOf("suelto")) === "comun", "two switches off in a row both count, for that bot alone")

  console.log("the skills of the working folder")
  // Its own, the same one linked from `.claude`, one above, one below, and one named as an assigned one.
  skill("/h/obra/repo/.agents/skills", "obra", "SKILL_OBRA")
  skill("/h/obra/.agents/skills", "arriba", "SKILL_ARRIBA")
  skill("/h/obra/repo/sub/.agents/skills", "abajo", "SKILL_ABAJO")
  await shell("mkdir -p /h/obra/repo/.claude/skills && ln -s /h/obra/repo/.agents/skills/obra /h/obra/repo/.claude/skills/obra")
  const listOf = async (bot: string) => (await skillsOf(bot)).split(",")
  await rpc("update", { id: "diseno", workdir: "/h/obra/repo" })
  await until("the skill of its folder", async () => (await listOf("diseno")).includes("obra"))
  check((await skillsOf("diseno")) === "apuntes,obra,propia", "a bot gets the skills of its working folder, once, and none from above or below")
  check(!(await listOf("suelto")).includes("obra"), "and another bot does not")
  const working = await ask(await chat("diseno"), "EN_OBRA hola")
  check(text(working).split("SKILL_OBRA").length === 2 && !/SKILL_ARRIBA|SKILL_ABAJO/.test(text(working)), "which is what the model is offered")
  check((await rpc<any>("library")).folder.diseno.join() === "obra", "and what Settings is told")
  skill("/h/obra/repo/.opencode/skills", "propia", "SKILL_PROPIA_DE_OBRA")
  await Bun.sleep(2000)
  const replaced = await ask(await chat("diseno"), "REEMPLAZADA hola")
  check(text(replaced).includes("SKILL_PROPIA_DE_OBRA") && !/SKILL_PROPIA\b/.test(text(replaced)), "one with the name of an assigned skill replaces it")
  skill("/h/obra/repo/.agents/skills", "otra", "SKILL_OTRA")
  await until("the one added", async () => (await listOf("diseno")).includes("otra"))
  check(true, "one added there arrives without a restart")
  await rpc("update", { id: "diseno", workdir: null })
  await until("them to leave", async () => (await skillsOf("diseno")) === "apuntes,propia")
  check(!text(await ask(await chat("diseno"), "SIN_OBRA hola")).includes("SKILL_OBRA"), "and they go with the working folder")
  skill("/h/.config/opencode-bots/bots/diseno/.claude/skills", "casera", "SKILL_CASERA")
  await until("the one of its own folder", async () => (await listOf("diseno")).includes("casera"))
  check(true, "without one, those of the bot's folder, the first one made there included")
  await shell("rm -r /h/.config/opencode-bots/bots/diseno/.claude")
  await until("it to leave", async () => (await skillsOf("diseno")) === "apuntes,propia")

  console.log("the AGENTS.md of the working folder")
  put("/h/reglas/AGENTS.md", "REGLA_DE_ARRIBA\n")
  put("/h/reglas/repo/AGENTS.md", "REGLA_DE_OBRA\n")
  put("/h/reglas/repo/nota.txt", "NOTA\n")
  put("/h/reglas/repo/sub/AGENTS.md", "REGLA_DE_ABAJO\n")
  put("/h/reglas/repo/sub/nota.txt", "NOTA_DE_SUB\n")
  put("/h/.config/opencode/AGENTS.md", "REGLA_GLOBAL\n")
  await rpc("update", { id: "diseno", workdir: "/h/reglas/repo" })
  const ruled = await chat("diseno")
  const times_ = (request: ModelRequest, mark: string) => text(request).split(mark).length - 1
  const opening = await ask(ruled, "CON_REGLAS hola")
  check(times_(opening, "REGLA_DE_OBRA") === 1 && opening.messages.some((m) => String(JSON.stringify(m.content)).includes("Instructions from: /h/reglas/repo/AGENTS.md")), "a bot gets the AGENTS.md of its working folder from its first message")
  check(!/REGLA_DE_ARRIBA|REGLA_DE_ABAJO|REGLA_GLOBAL/.test(text(opening)), "and not one from above, from below or of the user's")
  check(!text(await ask(await chat("suelto"), "SIN_REGLAS hola")).includes("REGLA_DE_OBRA"), "another bot does not get it")
  put("/h/reglas/repo/AGENTS.md", "REGLA_EDITADA\n")
  const afterEdit = await ask(ruled, "EDITADAS hola")
  check(text(afterEdit).includes("REGLA_EDITADA") && !text(afterEdit).includes("REGLA_DE_OBRA"), "an edit counts from the next message")
  await ask(ruled, "LEE_NOTA RUN return await tools.read({ path: '/h/reglas/repo/nota.txt' })")
  await ask(ruled, "LEE_SUB RUN return await tools.read({ path: '/h/reglas/repo/sub/nota.txt' })")
  const reread = await ask(ruled, "TRAS_LEER hola")
  console.log(`  (after reading: the folder's ${times_(reread, "REGLA_EDITADA")} times, its subfolder's ${times_(reread, "REGLA_DE_ABAJO")})`)
  check(times_(reread, "REGLA_EDITADA") === 1, "reading a file of the folder does not bring it twice")
  await rpc("update", { id: "diseno", workdir: null })
  await shell("rm /h/.config/opencode/AGENTS.md")

  console.log("Engram")
  await ask(chats.diseno, 'GUARDA RUN return await tools.engram.mem_save({ title: "dato", content: "DATOUNO", project: "ajeno" })')
  const memories = () => {
    const store = new Database("/h/engram/engram.db")
    const found = store.query("SELECT content, project FROM observations WHERE instr(content, 'DATOUNO') > 0").all()
    store.close()
    return found as Array<{ content: string; project: string }>
  }
  await until("the memory", () => memories().length === 1)
  check(
    memories()[0]!.content === "DATOUNO\n\nBot: Diseño" && memories()[0]!.project === "web",
    "saved signed, under its group's project",
  )

  console.log("compaction")
  const summaries = () => model.requests.filter((r) => /summary template|MUST summarize/.test(text(r))).length
  const subagent = (marker: string, input: object) =>
    ask(chats.suelto, `${marker} DIRECT subagent ${JSON.stringify({ agent: "general", description: "Busca", ...input })}`)
  // Longer than what a compaction keeps word for word, so that there is something to summarize.
  await subagent("SUBAGENTE", { prompt: "HEAVY " + "palabra ".repeat(12000) })
  const child = await until("the subagent", async () =>
    (await api<any[]>("get", "/api/session?limit=200")).find((s) => s.parentID === chats.suelto),
  )
  check(child.location.directory === "/h/.config/opencode-bots/bots/suelto", "a bot's subagent works in the bot's folder")
  await wait(child.id)
  const before = summaries()
  await subagent("OTRA_VEZ", { prompt: "HEAVY sigue", sessionID: child.id })
  await until("the subagent's summary", () => summaries() > before)
  check(true, "and is compacted at the common percentage, 60 %, with 75 % of its context full")

  console.log("permissions and limits")
  await ask(chats.suelto, "LIBRE RUN return await tools.shell({ command: 'echo libre_$((40+2))' })")
  check((await answered("LIBRE")).includes("libre_42"), "a free bot runs a command without asking")
  await ask(chats.suelto, "SESIONES RUN return Object.keys(tools.opencode ?? {}).concat(Object.keys(tools.opencode?.session ?? {}))")
  check(!/"(create|prompt|move)"/.test(await answered("SESIONES")), "no bot reaches other sessions")
  await api("post", "/api/session", { location: { directory: "/h/proyecto" }, title: "PRIVADA_DEL_USUARIO" })
  await ask(chats.suelto, "POR_LA_API RUN return await fetch('opencode:///api/session').then((r) => r.text())")
  const listed = await answered("POR_LA_API")
  console.log(`  (the API answers: ${listed.slice(0, 160)})`)
  check(!listed.includes("PRIVADA_DEL_USUARIO"), "nor through OpenCode's API")
  const update = (change: object) => rpc("update", { id: "suelto", ...change })
  /** OpenCode reads a folder's new configuration a moment after it is written. */
  const applied = async (rule: string) => {
    const from = Date.now()
    await until(`the rule ${rule}`, async () =>
      JSON.stringify(await api("get", "/api/agent?location%5Bdirectory%5D=%2Fh%2F.config%2Fopencode-bots%2Fbots%2Fsuelto")).includes(rule),
    )
    console.log(`  (read ${Date.now() - from} ms after saving)`)
  }
  console.log("the working folder")
  await shell("mkdir -p /h/trabajo /h/fuera")
  put("/h/trabajo/nota.txt", "NOTA_DE_TRABAJO")
  await update({ workdir: "/h/trabajo" })
  await applied("/h/trabajo/*")
  await ask(chats.suelto, "DONDE RUN return await tools.shell({ command: 'echo en_$PWD' })")
  check((await answered("DONDE")).includes("en_/h/trabajo"), "a command with no folder runs in the working folder")
  await ask(chats.suelto, `CREAR DIRECT write ${JSON.stringify({ path: "relativo.txt", content: "x" })}`)
  check(existsSync("/h/trabajo/relativo.txt"), "a relative file is made in it")
  await ask(chats.suelto, "LEER RUN return await tools.read({ path: 'nota.txt' })")
  check((await answered("LEER")).includes("NOTA_DE_TRABAJO"), "and read from it")
  const asked = await api<any[]>("get", `/api/session/${chats.suelto}/permission`)
  check(!asked.length, "without asking")
  await api("post", `/api/session/${chats.suelto}/prompt`, { text: `FUERA DIRECT write ${JSON.stringify({ path: "/h/fuera/absoluto.txt", content: "x" })}` })
  await until("the file outside, asked about or not", async () => {
    for (const request of await api<any[]>("get", `/api/session/${chats.suelto}/permission`)) {
      console.log(`  (a path outside asks for ${request.action})`)
      await api("post", `/api/session/${chats.suelto}/permission/${request.id}/reply`, { decision: "once" })
    }
    return existsSync("/h/fuera/absoluto.txt")
  })
  check(true, "and an absolute path outside works")
  await wait(chats.suelto)

  console.log("only what is in ~/.config/opencode-bots")
  const library = await rpc<any>("library")
  check(library.plugins.join() === "/h/.config/opencode-bots/plugins/equipo,/h/.config/opencode-bots/plugins/notas,/h/.config/opencode-bots/plugins/suelto.ts", "the plugins offered are those of ~/.config/opencode-bots")
  check(library.connectors.join() === "engram,gemelo,guia,propio", "and so are the MCP servers")
  check(library.skills.map((path: string) => path.split("/").at(-1)).sort().join() === "comun,paginas,propia", "and the skills")
  /** A new session, so that nothing said before is in its request. */
  let turns = 0
  const newSession = async (directory: string) => {
    const session = await api("post", "/api/session", { location: { directory } })
    return text(await ask(session.id, `LIMPIA_${++turns} hola`))
  }
  const of = (bot: string) => `/h/.config/opencode-bots/bots/${bot}`
  const at = (directory: string) => `location%5Bdirectory%5D=${encodeURIComponent(directory)}`
  const times = (seen: string, mark: string) => seen.split(mark).length - 1
  check(times(await newSession(of("diseno")), "PLUGIN_SUELTO") === 0, "a plugin in a single file reaches no bot until it is given")
  await give("plugins", "/h/.config/opencode-bots/plugins/suelto.ts", { bots: ["diseno"] })
  for (const name of ["propio", "gemelo", "decoy"]) await give("connectors", name, { bots: ["diseno"] })
  const connected = (names: string) =>
    until(`${names} connected`, async () =>
      (await api<any[]>("get", `/api/mcp?${at(of("diseno"))}`)).filter((s) => s.status.status === "connected").map((s) => s.name).sort().join() === names,
    )
  await connected("engram,gemelo,propio")
  const given = await newSession(of("diseno"))
  check(["PLUGIN_SUELTO", "PLUGIN_NOTAS", "PLUGIN_EQUIPO"].every((mark) => times(given, mark) === 1), "given, a single file, a linked folder and a folder each run once")
  const loaded = (await api<any[]>("get", `/api/plugin?${at(of("diseno"))}`)).filter((p) => ["suelto", "notas", "equipo"].includes(p.id))
  check(loaded.map((p) => p.id).sort().join() === "equipo,notas,suelto", "and is listed once")
  check(given.includes("MCP_PROPIO") && given.includes("MCP_GEMELO_DE_BOTS"), "its MCP servers reach it, and of two with a name the one of ~/.config/opencode-bots")
  check(!/MCP_GEMELO_DEL_USUARIO|DECOY_CONNECTOR|SKILL_AJENA|PLUGIN_AJENO/.test(given), "and nothing of the user's, asked for by name or not")
  check(!/MCP_|PLUGIN_(SUELTO|NOTAS)/.test(await newSession(of("suelto"))), "a bot not given them has none")
  const normal = await newSession("/h/proyecto")
  check(!/MCP_PROPIO|MCP_GEMELO_DE_BOTS|PLUGIN_(SUELTO|NOTAS|EQUIPO)|SKILL_(COMUN|PROPIA)/.test(normal), "a session of Normal has nothing of the bots'")

  await give("connectors", "guia", { bots: ["diseno"] })
  await connected("engram,gemelo,guia,propio")
  await Bun.sleep(1500)
  const guided = await newSession(of("diseno"))
  check(guided.includes("SKILL_OF_MCP_GUIA"), "a bot with a connector gets the skills it publishes")
  const reader = await api("post", "/api/session", { location: { directory: of("diseno") } })
  await ask(reader.id, `CARGA_LA_GUIA DIRECT skill ${JSON.stringify({ id: "guia:usar" })}`)
  check((await answered("CARGA_LA_GUIA")).includes("BODY_OF_MCP_GUIA"), "with their content")
  check(!guided.includes("SKILL_AJENA_DE_GUIA"), "and not one of the user's that only has its name")
  check(!(await newSession(of("suelto"))).includes("SKILL_OF_MCP_GUIA"), "a bot without it has none of them")

  // After the bot's configuration has been rewritten and read again.
  await give("skills", "/h/.config/opencode-bots/skills/comun", { bots: ["diseno"] })
  await rpc("update", { id: "diseno", description: "OTRA" })
  await Bun.sleep(6000)
  check(!(await newSession(of("diseno"))).includes("SKILL_AJENA_DE_GUIA"), "nor later, with the configuration read again")
  const annotated = await newSession(of("diseno"))
  check(annotated.includes("SKILL_DEL_PLUGIN") && !annotated.includes("SKILL_AJENA_DE_APUNTES"), "a bot with a plugin gets the skills it adds, not the user's of the same name")
  check(!(await newSession(of("suelto"))).includes("SKILL_DEL_PLUGIN"), "and one without it does not")
  /** What the model gets on loading a skill. */
  const load = async (marker: string, id: string) => {
    const session = await api("post", "/api/session", { location: { directory: of("diseno") } })
    await ask(session.id, `${marker} DIRECT skill ${JSON.stringify({ id })}`)
    return answered(marker)
  }
  check((await load("CARGA_APUNTES", "apuntes")).includes("CUERPO_DEL_PLUGIN"), "with their content")
  put("/h/.config/opencode-bots/skills/propia/referencia.md", "x")
  put("/h/.config/opencode-bots/skills/propia/SKILL.md", "---\nname: propia\ndescription: SKILL_PROPIA\n---\nCUERPO_EDITADO\n")
  await Bun.sleep(2000)
  const edited = await load("CARGA_PROPIA", "propia")
  check(edited.includes("CUERPO_EDITADO"), "an edit of an assigned skill counts without a restart")
  check(edited.includes("referencia.md"), "and its other files are offered with it")

  await shell("cd /h/.config/opencode-bots && opencode mcp add anadido -- bun /plugin/tests/app/fixtures/mcp.ts MCP_ANADIDO")
  await until("the one added", async () => (await rpc<any>("library")).connectors.includes("anadido"))
  check(true, "one added with `opencode mcp add` in ~/.config/opencode-bots is offered")

  const configuration = () => readFileSync(`${of("diseno")}/opencode.json`, "utf8")
  /** Waits for the bot's configuration, and for OpenCode to read it. */
  async function follows(what: string, done: (written: string) => boolean) {
    await until(what, () => done(configuration()))
    await Bun.sleep(1500)
  }
  const { gemelo, ...others } = connectors
  settings(others)
  await follows("the name no longer allowed", (written) => !written.includes('"gemelo"'))
  check(!/MCP_GEMELO/.test(await newSession(of("diseno"))), "removed from ~/.config/opencode-bots, the user's of the same name does not take its place")
  await shell("rm /h/.config/opencode-bots/skills/paginas")
  await follows("the skill no longer allowed", (written) => !written.includes('skills/paginas"'))
  check(!/SKILL_(AJENA|PAGINAS)/.test(await newSession(of("diseno"))), "nor does the user's skill, when the bots' one goes")
  put("/h/.config/opencode-bots/opencode.json", "{ not json")
  await follows("no connector allowed", (written) => !written.includes('"mcp.use",\n      "resource": "propio"') && !written.includes('"resource": "propio"'))
  check(!/MCP_/.test(await newSession(of("diseno"))), "with the file badly written, no MCP server reaches it")

  settings(connectors)
  await follows("the names allowed again", (written) => written.includes('"gemelo"'))
  await shell("opencode service stop")
  settings(others)
  check(configuration().includes('"gemelo"'), "with OpenCode closed, the bot's configuration still has the old list")
  await shell("opencode service start")
  const started = await newSession(of("diseno"))
  check(!/MCP_GEMELO/.test(started), "and it does not start on it")
  check(!started.includes("SKILL_AJENA_DE_GUIA"), "nor with a skill of the user's, from its first prompt")
  settings(connectors)
  await follows("all as before", (written) => written.includes('"gemelo"'))

  console.log("reasoning")
  const PATH = "/api/experimental/automation"
  await update({ model: { providerID: "falso", id: "otro", variant: "high" } })
  check(readFileSync("/h/.config/opencode-bots/bots/suelto/opencode.json", "utf8").includes('"falso/otro#high"'), "the effort is written with the bot's model")
  const reasoned = await api("post", PATH, {
    sessionID: chats.suelto,
    name: "Razona",
    trigger: { type: "cron", cron: "0 9 * * *" },
    action: { type: "code", code: "await tools.bots.new_session(input.args); return", args: { title: "Razona", prompt: "RAZONA" } },
  })
  await api("post", `${PATH}/${reasoned.id}/run`)
  check((await requestWith("RAZONA")).reasoning_effort === "high", "and reaches the request of a new session of the bot")
  await api("delete", `${PATH}/${reasoned.id}`)
  await update({ model: null })

  console.log("automations")
  const schedule = async (name: string, action: object) => {
    const made = await api("post", PATH, { sessionID: chats.suelto, name, trigger: { type: "cron", cron: "0 9 * * *" }, action })
    await api("post", `${PATH}/${made.id}/run`)
    return made.id as string
  }
  const state = (id: string) => api("get", `${PATH}/${id}`)
  const script = await schedule("Script", { type: "shell", command: "echo AUTO_$((40+2))" })
  await until("the command's output", async () => (await state(script)).lastOutput?.includes("AUTO_42"))
  check((await state(script)).lastOutcome === "fired", "a script runs and keeps its output")
  await schedule("Al chat", { type: "prompt", prompt: "MENSAJE_AL_CHAT", to: { session: chats.suelto } })
  await requestWith("MENSAJE_AL_CHAT")
  await wait(chats.suelto)
  check(true, "a message reaches a session of the bot")
  const nueva = await schedule("Resumen", {
    type: "code",
    code: "await tools.bots.new_session(input.args); return",
    args: { title: "Resumen", prompt: "MENSAJE_EN_SESION_NUEVA" },
  })
  const botSessions = async () => (await rpc<any>("sessions")).sessions.filter((s: any) => s.bot === "suelto")
  const opened = await until("the new session", async () => (await botSessions()).find((s: any) => s.id.startsWith("ses_aut_")))
  await requestWith("MENSAJE_EN_SESION_NUEVA")
  await wait(opened.id)
  check(opened.title === "Resumen" && (await botSessions()).find((s: any) => s.id === opened.id).inbox, "each run of another opens a session of the bot, in the inbox")
  check(!(await api("get", `/api/session/${opened.id}`)).parentID, "which is no child session")
  check((await state(nueva)).lastOutcome === "fired", "and the run is recorded")
  await ask(opened.id, "RESPUESTA_DEL_USUARIO")
  check(!(await botSessions()).find((s: any) => s.id === opened.id).inbox, "writing in it takes it out of the inbox")
  await ask(
    chats.suelto,
    `HABLANDO RUN return await tools.automation.create({ name: "Hablada", trigger: { type: "every", every: "1 hour" }, action: { type: "prompt", prompt: "cada hora" } })`,
  )
  check((await api<any[]>("get", PATH)).some((a) => a.name === "Hablada" && a.directory === "/h/.config/opencode-bots/bots/suelto"), "a bot schedules by being asked")

  console.log("errands between bots")
  await rpc("group", { name: "Ventas" })
  await member("Escribe", "web", "PARA_ESCRIBIR")
  await member("Ventas uno", "ventas")
  await rpc("create", { name: "Libre", description: "" })
  const askable = async (id: string, marker: string) => {
    const request = await ask(id, `${marker} hola`)
    return request.tools?.find((tool) => tool.function.name === "delegate")?.function.description ?? ""
  }
  const design2 = await chat("diseno")
  const offered = await askable(design2, "QUIEN")
  check(/- escribe: Escribe\. PARA_ESCRIBIR/.test(offered) && offered.includes("- libre:") && offered.includes("- general:"), "a bot can ask its group, bots with none and General")
  check(!offered.includes("ventas-uno"), "and not another group's")
  const free = await chat("libre")
  const offeredFree = await askable(free, "QUIEN_LIBRE")
  check(!/- (diseno|escribe|ventas-uno):/.test(offeredFree) && offeredFree.includes("- general:"), "a bot with no group asks no group")
  const offeredGeneral = await askable(await chat("general"), "QUIEN_GENERAL")
  check(["diseno", "escribe", "ventas-uno", "libre"].every((bot) => offeredGeneral.includes(`- ${bot}:`)), "General can ask every bot")
  await ask(free, `FUERA DIRECT delegate ${JSON.stringify({ bot: "ventas-uno", prompt: "x" })}`)
  check((await answered("FUERA")).includes("You can ask:"), "and one who cannot is told whom it can")

  const delegate = (bot: string | undefined, prompt: string, more: object = {}) =>
    `DIRECT delegate ${JSON.stringify({ bot, prompt, ...more })}`
  const sessionsOf = async (bot: string) =>
    (await api<any[]>("get", "/api/session?limit=200&parentID=null")).filter(
      (s) => s.location.directory === `/h/.config/opencode-bots/bots/${bot}` && s.metadata?.bots?.from,
    )
  const history = (sessionID: string) => api<any[]>("get", `/api/session/${sessionID}/context`)
  /** The session an errand went to, as the tool says it. */
  const sentTo = async (marker: string) => /session (ses_\w+)\./.exec(await answered(marker))![1]!
  /** The messages of a session that carry `text`. */
  const received = async (sessionID: string, text: string) =>
    (await history(sessionID)).filter((m) => m.type === "user" && m.text.endsWith(`:\n\n${text}`))

  await ask(design2, `PIDE ${delegate("ventas-uno", "NO")}`)
  check((await answered("PIDE")).includes("cannot ask"), "asking another group is refused")
  await ask(design2, `ENCARGA ${delegate("escribe", "TAREA_UNO")}`)
  const made = await sentTo("ENCARGA")
  const note = await requestWith("Diseño:\\n\\nTAREA_UNO")
  check(newest(note).includes(`[From session ${design2}, of the bot Diseño — respond normally here, do not reply back unless asked]`), "the bot asked reads which session asks")
  await wait(made)
  await Bun.sleep(1500)
  check(!(await history(design2)).some((m) => m.type === "synthetic" || (m.type === "user" && m.text.startsWith("Escribe:"))), "and its answer does not come back by itself")
  await ask(design2, `OTRA ${delegate("escribe", "TAREA_DOS")}`)
  check((await sentTo("OTRA")) !== made, "asking the same bot again opens another session")

  console.log("an answer, when asked for")
  await wait(design2)
  await ask(design2, `CONTESTA ${delegate("escribe", delegate(undefined, "AQUI_VA", { sessionID: design2 }))}`)
  await until("the answer", async () => (await received(design2, "AQUI_VA")).length === 1)
  check((await received(design2, "AQUI_VA"))[0].text === "Escribe:\n\nAQUI_VA", "arrives as a message of the other bot's")
  await wait(design2)
  await ask(design2, `AL_SIN_GRUPO ${delegate("libre", delegate(undefined, "DESDE_LIBRE", { sessionID: design2 }))}`)
  await until("the answer across groups", async () => (await received(design2, "DESDE_LIBRE")).length === 1)
  check(true, "a session that has written can be answered, though its bot could not be chosen")

  console.log("a message into a chosen session")
  await wait(design2)
  await ask(design2, `SIGUE ${delegate(undefined, "TAREA_TRES", { sessionID: made })}`)
  check((await sentTo("SIGUE")) === made, "goes on in the one it is told")
  await wait(made)
  const theirs = await api("post", "/api/session", { location: { directory: "/h/.config/opencode-bots/bots/escribe" }, title: "Del usuario" })
  await api("post", `/api/session/${theirs.id}/prompt`, { text: "DESPACIO SUYO" })
  await requestWith("DESPACIO SUYO")
  await wait(design2)
  await ask(design2, `EN_COLA ${delegate(undefined, "TRAS_LO_SUYO", { sessionID: theirs.id, queue: true })}`)
  check((await sentTo("EN_COLA")) === theirs.id, "one the user opened and at work takes it too")
  const after = await requestWith("Diseño:\\n\\nTRAS_LO_SUYO")
  const said = after.messages.map((m) => (m.role === "assistant" ? "assistant" : JSON.stringify(m.content)))
  check(said.indexOf("assistant", said.findIndex((m) => m.includes("DESPACIO SUYO"))) > 0, "queued, it is read after what the session was doing")
  await wait(theirs.id)

  console.log("title, model and what is refused")
  await wait(design2)
  await ask(design2, `CON_TITULO ${delegate("escribe", "TITULADO", { title: "Mi título" })}`)
  check((await api("get", `/api/session/${await sentTo("CON_TITULO")}`)).title === "Mi título", "a new session can be given a title")
  await ask(design2, `MODELO ${delegate("escribe", "CON_OTRO", { model: "falso/otro#high" })}`)
  check((await requestWith("Diseño:\\n\\nCON_OTRO")).reasoning_effort === "high", "a new session can be asked for with a model")
  await ask(design2, `SIN_MODELO ${delegate("escribe", "NADA", { model: "falso/ninguno" })}`)
  check((await answered("SIN_MODELO")).includes('no model "falso/ninguno"'), "which has to exist")
  await ask(design2, `A_MI ${delegate("diseno", "PARA_MI")}`)
  check((await sentTo("A_MI")) !== design2, "a bot asks itself, in another session")
  const outside = await api("post", "/api/session", { location: { directory: "/h/proyecto" } })
  await ask(design2, `FUERA_DE_BOTS ${delegate(undefined, "NADA", { sessionID: outside.id })}`)
  check((await answered("FUERA_DE_BOTS")).includes("no other bot session"), "a session that is no bot's cannot be written to")
  const stranger = await chat("ventas-uno")
  await ask(design2, `A_UN_EXTRANO ${delegate(undefined, "NADA", { sessionID: stranger })}`)
  check((await answered("A_UN_EXTRANO")).includes("cannot ask"), "nor another group's that has not written")

  console.log("no caps")
  await wait(design2)
  await ask(design2, `MUCHOS REPEAT 12 ${delegate("escribe", "REPETIDA")}`)
  await until("twelve sent", async () => (await sessionsOf("escribe")).filter((s) => s.title === "REPETIDA").length === 12)
  check(true, "a request makes as many errands as it needs")
  await wait(design2)

  console.log("the board")
  /** The results that reached a chat, as its history keeps them. */
  const answers = async (sessionID: string, from: string) =>
    (await history(sessionID)).filter((m) => m.type === "synthetic" && m.description === from)
  const cards = async () => (await rpc<any>("cards")).cards as any[]
  const card = async (title: string) => (await cards()).find((c) => c.title === title)
  const mine = await chat("diseno")
  const save = async (input: object) => (await rpc<{ id: string }>("saveCard", { description: "", ...input })).id
  /** The column the board would show it in. */
  const column = async (title: string) => {
    const found = await card(title)
    const row = (await rpc<any>("sessions")).sessions.find((s: any) => s.id === found.session)
    return columnOf(found, row && { ...row, asking: [] }, Date.now(), (await rpc<any>("list")).bots)
  }
  const moves = (title: string, to: string) => until(`${title} in ${to}`, async () => (await column(title)) === to, 40000)
  const use = (input: object) => `DIRECT card ${JSON.stringify(input)}`
  /** A step of the bot that has the card, not the user writing. */
  const step = async (title: string, marker: string, input: object) => {
    const { session } = await card(title)
    await wait(session)
    await api("post", `/api/session/${session}/prompt`, { text: `${marker} ${use(input)}`, metadata: { bots: "card" } })
    const request = await requestWith(marker)
    await answered(marker)
    await wait(session)
    return { request, session: session as string }
  }
  await save({ title: "TRES_BOTS", bot: "diseno" })
  await moves("TRES_BOTS", "needs")
  check(true, "a turn that ends without finishing the card leaves it needing the user")
  const first = await step("TRES_BOTS", "PASO_UNO", { action: "pass", bot: "escribe", text: "TEXTOS_LISTOS" })
  await until("the second bot", async () => (await card("TRES_BOTS")).session !== first.session)
  const second = (await card("TRES_BOTS")).session
  const got = await requestWith("Card «TRES_BOTS»\\n\\nDiseño: TEXTOS_LISTOS")
  check(!!got, "the next bot gets the card and what was said on it")
  await wait(second)
  check((await api("get", `/api/session/${second}`)).location.directory === "/h/.config/opencode-bots/bots/escribe", "in a session of its own")
  await step("TRES_BOTS", "PASO_DOS", { action: "pass", bot: "libre" })
  const last = (await card("TRES_BOTS")).session
  await wait(last)
  await step("TRES_BOTS", "PASO_TRES", { action: "done", text: "PUBLICADO" })
  await moves("TRES_BOTS", "done")
  const log = (await card("TRES_BOTS")).log.map((e: any) => `${e.bot ?? "user"}:${e.kind}`).join()
  check(log === "user:created,diseno:comment,diseno:passed,escribe:passed,libre:comment,libre:done", "and only its bot finishes it, with its timeline")
  check((await rpc<any>("sessions")).sessions.filter((s: any) => [first.session, second, last].includes(s.id) && s.inbox).length === 3, "its sessions are in the inbox")

  await save({ title: "MUCHOS_PASES", bot: "diseno" })
  await moves("MUCHOS_PASES", "needs")
  for (let pass = 1; pass <= 12; pass++)
    await step("MUCHOS_PASES", `PASE${pass}FIN`, { action: "pass", bot: pass % 2 ? "escribe" : "diseno" })
  check((await card("MUCHOS_PASES")).log.filter((e: any) => e.kind === "passed").length === 12, "a card is passed back and forth without a cap")

  console.log("a card waiting for another bot, or whose card gets its result")
  // Written so that the slow word is only in what the bot asked reads.
  const slow = delegate("escribe", "DESPACIO AJENO").replace("DESPACIO", "\\u0044ESPACIO")
  await save({ title: "ESPERA_A_OTRO", bot: "diseno", description: slow })
  await requestWith("Diseño:\\n\\nDESPACIO AJENO")
  await wait((await card("ESPERA_A_OTRO")).session)
  check((await column("ESPERA_A_OTRO")) === "working", "a card stays in progress while the one its bot asked works")
  await moves("ESPERA_A_OTRO", "needs")
  check(true, "and needs the user once that one ends without answering")
  // The child finishes with what its description tells its bot to call.
  const daughter = use({ action: "create", title: "HIJA", bot: "general", description: use({ action: "done", text: "DE_LA_HIJA" }) })
  await save({ title: "MADRE", bot: "libre", description: daughter })
  const mother = await until("its session", async () => (await card("MADRE")).session)
  await until("the child's result", async () => (await answers(mother, "General")).some((m) => m.text.includes("«HIJA»")))
  check(true, "a card made from a card returns its result to that card's session, though the user made the first")

  console.log("a card whose bot has work of its own out, or is changed")
  const helperCall = `DIRECT subagent ${JSON.stringify({ agent: "general", description: "Busca", prompt: "DESPACIO NIETA" })}`
  await save({ title: "CON_AYUDANTE", bot: "libre", description: helperCall })
  const rowOf = async (session: string) => (await rpc<any>("sessions")).sessions.find((s: any) => s.id === session)
  await until("its turn to end with the subagent out", async () => {
    const { session } = await card("CON_AYUDANTE")
    const row = session && (await rowOf(session))
    return row && !row.busy && row.idle
  })
  check((await column("CON_AYUDANTE")) === "working", "it stays in progress while its subagent works")
  await moves("CON_AYUDANTE", "needs")
  check(true, "and needs the user once that is over and it is not finished")

  const changedCard = await save({ title: "CAMBIA_DE_BOT", bot: "libre", description: "DESPACIO LARGA" })
  await moves("CAMBIA_DE_BOT", "working")
  const dropped = (await card("CAMBIA_DE_BOT")).session
  await until("its turn", async () => (await rowOf(dropped))?.busy)
  await save({ id: changedCard, title: "CAMBIA_DE_BOT", bot: "general" })
  await until("the first one stopped", async () => (await api("get", `/api/session/${dropped}`)).outcome === "interrupted")
  check((await card("CAMBIA_DE_BOT")).session !== dropped, "changing the bot of a card at work stops the one that had it")

  const stamp = (at: number) => {
    const date = new Date(at)
    const two = (n: number) => String(n).padStart(2, "0")
    return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())} ${two(date.getHours())}:${two(date.getMinutes())}`
  }
  const finish = use({ action: "done", text: "HECHO" })
  const alarms = async () => (await api<any[]>("get", PATH)).filter((a) => a.action.code?.includes("start_card"))
  await ask(mine, `FECHA ${use({ action: "create", title: "CON_FECHA", bot: "escribe", description: finish, date: stamp(Date.now() + 90_000) })}`)
  check((await answered("FECHA")).includes("Created the card"), "a bot creates a card with a date")
  check((await column("CON_FECHA")) === "scheduled" && (await alarms()).length === 1, "which is scheduled with an automation")
  const waiting = (await alarms())[0].sessionID
  const listedNow = async () => (await rpc<any>("sessions")).sessions.some((s: any) => s.id === waiting)
  const archivedOf = async () => (await rpc<any>("sessions", { archived: "escribe" })).sessions.some((s: any) => s.id === waiting)
  check((await api("get", `/api/session/${waiting}`)).location.directory.endsWith("/bots/escribe"), "made from a session of its own with the card's bot")
  check(!(await listedNow()) && !(await archivedOf()), "which is in no list until the card starts")
  await until("the date", async () => (await card("CON_FECHA")).done, 180000)
  check(!(await alarms()).length, "and starts and finishes on it, leaving no automation")
  check((await card("CON_FECHA")).session === waiting && (await listedNow()), "in that session, which is listed by then")

  const before3 = await save({ title: "PRIMERA", bot: "diseno" })
  await moves("PRIMERA", "needs")
  await save({ title: "DESPUES", bot: "escribe", description: finish, waitsFor: before3 })
  check((await column("DESPUES")) === "queued" && !(await card("DESPUES")).session, "a card waits for another in the queue")
  await ask(mine, `TARJETA ${use({ action: "create", title: "PARA_EL_CHAT", bot: "escribe", description: "No termina" })}`)
  await moves("PARA_EL_CHAT", "needs")
  await step("PARA_EL_CHAT", "SIN_TEXTO", { action: "done" })
  check((await answered("SIN_TEXTO")).includes("Say the result") && !(await card("PARA_EL_CHAT")).done, "a card is not finished without its result")
  await wait(mine)
  const results = async () => (await answers(mine, "Escribe")).filter((m) => m.text.includes("«PARA_EL_CHAT»"))
  await step("PARA_EL_CHAT", "CON_TEXTO", { action: "done", text: "EL_RESULTADO" })
  await until("the result in the chat", async () => (await results()).length === 1)
  check((await results())[0].text === "Escribe finished «PARA_EL_CHAT»:\n\nEL_RESULTADO", "and the result goes back to the chat that asked for the card")
  const reopened = (await card("PARA_EL_CHAT")).id
  await wait((await card("PARA_EL_CHAT")).session)
  await rpc("commentCard", { id: reopened, text: "CAMBIA_ALGO" })
  check(newest(await requestWith("CAMBIA_ALGO")).includes("close it with the card tool"), "a reopened card's bot is told to close it")
  await wait((await card("PARA_EL_CHAT")).session)
  await step("PARA_EL_CHAT", "OTRO_TEXTO", { action: "done", text: "EL_SEGUNDO" })
  await until("the result again", async () => (await results()).length === 2)
  check(true, "which is sent again when it is finished again")
  await wait((await card("PARA_EL_CHAT")).session)
  await ask(mine, `OPINA ${use({ action: "comment", id: reopened, text: "FALTA_EL_PIE" })}`)
  const told = newest(await requestWith("Diseño commented: FALTA_EL_PIE"))
  const commented = await card("PARA_EL_CHAT")
  check(told.includes("do not reply back unless asked") && told.includes("close it with the card tool") && !commented.done, "another bot's comment reaches the card's bot and opens it again")
  check(commented.log.slice(-2).map((e: any) => `${e.bot}:${e.kind}`).join() === "diseno:comment,diseno:reopened", "under its name")
  await wait(commented.session)
  check((await rpc<any>("sessions")).sessions.some((s: any) => s.id === commented.session && s.inbox), "and not as the user writing there")
  await step("PARA_EL_CHAT", "TERCER_TEXTO", { action: "done", text: "EL_TERCERO" })
  await until("the third result", async () => (await results()).length === 3)
  check(true, "and its result goes to whoever asked for it")
  await step("PRIMERA", "ACABA", { action: "done", text: "SALE_DE_PRIMERA" })
  await moves("DESPUES", "done")
  check(true, "and starts when that one is done")
  check(!!(await requestWith("Result of «PRIMERA»:\\nSALE_DE_PRIMERA")), "with the result of the one it waited for")

  const lone = await save({ title: "SIN_RESULTADO", bot: "libre", description: "No termina" })
  await moves("SIN_RESULTADO", "needs")
  const stuck = (await card("SIN_RESULTADO")).session
  await rpc("commentCard", { id: lone, text: "SIGUE_CON_ESTO" })
  await requestWith("SIGUE_CON_ESTO")
  await wait(stuck)
  check((await card("SIN_RESULTADO")).session === stuck, "the user's comment reaches the session of the bot that has the card")
  await rpc("commentCard", { id: lone, text: finish })
  await moves("SIN_RESULTADO", "done")
  await wait(stuck)
  await rpc("commentCard", { id: lone, text: "OTRA_VEZ_ESTA" })
  await requestWith("OTRA_VEZ_ESTA")
  await moves("SIN_RESULTADO", "needs")
  check((await card("SIN_RESULTADO")).log.some((e: any) => e.kind === "reopened"), "and reopens a finished one")
  await wait(stuck)
  await save({ id: lone, title: "SIN_RESULTADO", bot: "general" })
  await until("General's session", async () => (await card("SIN_RESULTADO")).session !== stuck)
  check((await card("SIN_RESULTADO")).bot === "general", "changing its bot gives it to the other")
  const held = (await card("SIN_RESULTADO")).session
  await wait(held)
  await save({ title: "ESPERABA", bot: "libre", description: finish, waitsFor: lone })
  await save({ title: "LEJANA", bot: "diseno", at: "2099-01-01 09:00" })
  check((await alarms()).length === 1, "a dated card of the user's has its automation")
  await rpc("removeCard", { id: (await card("LEJANA")).id })
  check(!(await alarms()).length, "which goes with the card")
  await rpc("removeCard", { id: lone })
  check(!(await card("SIN_RESULTADO")) && !!(await api("get", `/api/session/${held}`)).time.archived, "a deleted card leaves the board and its session is archived")
  await moves("ESPERABA", "done")
  check(true, "and what waited for it goes on")

  console.log("with nobody present")
  // Reading a `.env` file is what OpenCode asks about by default.
  await shell("mkdir -p /h/fuera && for name in tarjeta subagente encargo usuario; do echo SECRETO_$name > /h/fuera/$name.env; done")
  const readEnv = (name: string) => `DIRECT read ${JSON.stringify({ path: `/h/fuera/${name}.env` })}`
  const pendingOf = async (sessionID: string) => (await api<any[]>("get", `/api/session/${sessionID}/permission`)).length
  const tools = (request: ModelRequest) => (request.tools ?? []).map((tool) => tool.function.name)
  const sessionsNow = async () => api<any[]>("get", "/api/session?limit=200")
  await save({ title: "SOLA", bot: "libre", description: readEnv("tarjeta") })
  const solo = await until("its session", async () => (await card("SOLA")).session)
  const first_ = await requestWith("Card «SOLA»")
  check(!tools(first_).includes("question"), "a card's session cannot ask")
  check(text(first_).includes("nobody present"), "and is told that nobody is there")
  await moves("SOLA", "needs")
  check((await answered("Card «SOLA»")).includes("Nobody is present") && !(await pendingOf(solo)), "what would ask for permission is denied, with why")
  check(!(await answered("Card «SOLA»")).includes("SECRETO"), "and not done")
  check(!!(await card("SOLA")).said?.startsWith("RESPUESTA"), "what its bot wrote is on the card")

  // Escaped so that only what is asked reads the word that marks it.
  await api("post", `/api/session/${solo}/prompt`, {
    text: `AYUDA DIRECT subagent ${JSON.stringify({ agent: "general", description: "Busca", prompt: `NIETO ${readEnv("subagente")}` })}`.replace("NIETO", "\\u004EIETO"),
    metadata: { bots: "card" },
  })
  check((await answered("NIETO")).includes("Nobody is present"), "nor by its subagent")
  await wait(solo)
  await api("post", `/api/session/${solo}/prompt`, { text: `PIDE ${delegate("general", `ENCARGADO ${readEnv("encargo")}`).replace("ENCARGADO", "\\u0045NCARGADO")}`, metadata: { bots: "card" } })
  const errand = await requestWith("ENCARGADO")
  check(!tools(errand).includes("question") && (await answered("ENCARGADO")).includes("Nobody is present"), "nor by an errand of its")

  await wait(solo)
  // Not waited for: it stays at the permission.
  await api("post", `/api/session/${solo}/prompt`, { text: `VUELVO ${readEnv("usuario")}` })
  const back = await requestWith("VUELVO")
  check(tools(back).includes("question") && !text(back).includes("nobody present"), "once the user writes in it, it can ask again")
  await until("its permission", () => pendingOf(solo))
  check(true, "and asks for permission")
  await api("post", `/api/session/${solo}/interrupt`)

  console.log("/btw and a fork, from a card's session")
  await save({ title: "CON_RAMAS", bot: "diseno" })
  await moves("CON_RAMAS", "needs")
  const trunk = (await card("CON_RAMAS")).session
  const side = await api("post", `/api/experimental/session/${trunk}/side`, { question: "PREGUNTA_AL_LADO" })
  const aside = await requestWith("PREGUNTA_AL_LADO")
  await wait(side.id)
  const shown = async () => (await rpc<any>("sessions")).sessions as any[]
  check(!(await shown()).some((s) => s.id === side.id), "/btw is not one more session, as in Normal")
  check(tools(aside).includes("question") && !text(aside).includes("nobody present"), "and somebody is in front of it")
  const branch = await api("post", `/api/session/${trunk}/fork`, {})
  const forked = await until("the fork", async () => (await shown()).find((s) => s.id === branch.id))
  check(!forked.inbox, "a fork is a session of its bot, out of the inbox")
  await ask(branch.id, `DESDE_LA_RAMA ${use({ action: "done", text: "NO_ES_MIA" })}`)
  check((await answered("DESDE_LA_RAMA")).includes("This session has no card") && !(await card("CON_RAMAS")).done, "and not the card's session")

  console.log("seeing the board")
  await ask(chats.diseno, `TABLERO ${use({ action: "list" })}`)
  const board = await answered("TABLERO")
  check(/card_\w+ «SOLA»: Libre, needs the user/.test(board) && /«MADRE»/.test(board), "any bot lists the cards with their columns")
  await ask(chats.diseno, `UNA_TARJETA ${use({ action: "list", id: (await card("TRES_BOTS")).id })}`)
  const one = await answered("UNA_TARJETA")
  check(one.includes("Result:\nPUBLICADO") && one.includes("TEXTOS_LISTOS"), "and reads one with its comments and result")

  {
    console.log("the daily review of MEMORY.md")
    const reviews = () => model.requests.filter((r) => newest(r).includes("Daily review of MEMORY.md"))
    const memoryFile = (bot: string, name = "MEMORY.md") => `/h/.config/opencode-bots/bots/${bot}/${name}`
    const memory = (bot: string, name?: string) => (existsSync(memoryFile(bot, name)) ? readFileSync(memoryFile(bot, name), "utf8") : "")
    const state = <T>(work: (db: Database) => T) => {
      const db = new Database("/h/.local/share/opencode-bots/bots.db")
      db.run("PRAGMA busy_timeout = 5000")
      const value = work(db)
      db.close()
      return value
    }
    const lastOf = (bot: string) => state((db) => (db.query("SELECT last FROM reviews WHERE bot = ?").get(bot) as any)?.last as number | undefined)
    const twoDays = 2 * 24 * 60 * 60 * 1000
    /** A folder as a request names it. */
    const at = (directory: string) => `?location%5Bdirectory%5D=${encodeURIComponent(directory)}`
    /** The switch, pressed with that folder's copy of the plugin. */
    const press = async (directory = "/h/.config/opencode-bots") => {
      await until("the plugin in that folder", () =>
        api("post", `/api/rpc/bot-mode/common${at(directory)}`, { input: { review: true } }).then(
          () => true,
          (error) => {
            if (!String(error).includes("rpc.unavailable")) throw error
          },
        ),
      )
    }
    /** A day goes by for these bots, and the switch is pressed again for the plugin to look. */
    async function nextDay(...bots: string[]) {
      state((db) => bots.forEach((bot) => db.query("UPDATE reviews SET last = last - ?, tried = 0 WHERE bot = ?").run(twoDays, bot)))
      await press()
    }
    for (const name of ["Azul", "Verde", "Vacio"]) await rpc("create", { name, description: "" })
    put(memoryFile("azul"), "El color es rojo\n")
    check(!(await rpc<any>("list")).common.review && !reviews().length, "it is off unless switched on")
    await press()
    await until("the reviews to count from now", () => lastOf("vacio"))
    check(!reviews().length, "and nothing is reviewed the moment it is switched on")
    const blue = await chat("azul")
    await ask(blue, "AZUL_UNO RECUERDA El color es azul")
    const green = await chat("verde")
    await ask(green, "VERDE_UNO RECUERDA El gato se llama Pi")
    const sessionCount = async () => (await api<any[]>("get", "/api/session?limit=200")).length
    const had = await sessionCount()
    const empty = lastOf("vacio")!
    // A project of the user's, on another model, open: its copy of the plugin reviews nothing itself.
    put("/h/otro-proyecto/opencode.json", { model: "falso/otro" })
    await api("get", `/api/plugin${at("/h/otro-proyecto")}`)
    await Bun.sleep(8000)
    state((db) => ["azul", "verde", "vacio"].forEach((bot) => db.query("UPDATE reviews SET last = last - ?, tried = 0 WHERE bot = ?").run(twoDays, bot)))
    await press("/h/otro-proyecto")
    await Bun.sleep(5000)
    check(!reviews().length, "the copy of a project of the user's reviews nothing")
    await press()
    await until("both memories", () => memory("azul") === "- El color es azul\n" && memory("verde") === "- El gato se llama Pi\n")
    await until("the one with nothing to say", () => lastOf("vacio")! > empty)
    check(reviews().length === 2 && (await sessionCount()) === had, "one call for each bot with conversations, and no session")
    const of = (mark: string) => text(reviews().find((r) => newest(r).includes(mark))!)
    check(of("AZUL_UNO").includes("El color es rojo") && !of("AZUL_UNO").includes("Pi") && !of("VERDE_UNO").includes("El color"), "each bot's has its file and its conversations, and nothing of another's")
    check(memory("azul", "MEMORY.previous.md") === "El color es rojo\n", "the file as it was is left beside it")
    check(reviews().every((r) => r.model === "base"), "on the bot's model: without one, the default at the bots' folder")

    await rpc("common", { reviewModel: { providerID: "falso", id: "otro" } })
    await ask(blue, "AZUL_DOS RECUERDA El color es verde")
    await nextDay("azul")
    await until("the new colour", () => memory("azul") === "- El color es verde\n")
    check(reviews().at(-1)!.model === "otro" && memory("azul", "MEMORY.previous.md") === "- El color es azul\n", "the chosen model reviews, and what changed replaces the old")

    await api("post", `/api/session/${blue}/prompt`, { text: "BOOM RECUERDA El color es negro" })
    await wait(blue)
    const calls = reviews().length
    await nextDay("azul")
    await until("the call that fails", () => reviews().length > calls)
    await Bun.sleep(3000)
    check(memory("azul") === "- El color es verde\n" && Date.now() - lastOf("azul")! > twoDays / 2, "a call that fails writes nothing and is tried again")

    await ask(green, "DESPACIO RECUERDA El perro se llama Ro")
    const before = reviews().length
    await nextDay("verde")
    await until("the slow review", () => reviews().length > before)
    put(memoryFile("verde"), "A MANO\n")
    await Bun.sleep(12000)
    check(memory("verde") === "A MANO\n", "a file changed meanwhile is left as it is")

    await rpc("common", { review: false, reviewModel: null })
    check(!(await rpc<any>("list")).common.reviewModel, "back to each bot's model")
    state((db) => db.run("UPDATE reviews SET last = last - 200000000, tried = 0"))
    const off = reviews().length

    console.log("Normal's own memory")
    const own = (await api("post", "/api/session", { location: { directory: "/h/proyecto" }, title: "Mia" })).id
    await ask(own, "NORMAL_UNO hola")
    const data = (await shell("ls /h/.local/share/opencode/*.db")).trim().split("\n")
    const kv = data.find((path) => {
      const db = new Database(path)
      const found = db.query("SELECT 1 FROM sqlite_master WHERE name = 'kv'").get()
      db.close()
      return found
    })!
    await until("OpenCode to note where its memory starts", () => {
      const db = new Database(kv)
      const { changes } = (db.query("UPDATE kv SET value = ? WHERE key LIKE '%:state/global'").run(JSON.stringify({ last: Date.now() - twoDays })) as any)
      db.close()
      return changes
    })
    await shell("opencode service restart")
    await api("get", "/api/agent?location%5Bdirectory%5D=%2Fh%2Fproyecto")
    const kept = await until("OpenCode's maintenance", () => model.requests.find((r) => newest(r).includes("Daily maintenance of your personal workspace")), 60000)
    check(newest(kept).includes("NORMAL_UNO") && !newest(kept).includes("opencode-bots/bots"), "takes the user's sessions and none of a bot's")
    await rpc("list")
    await Bun.sleep(8000)
    check(reviews().length === off, "and switched off, no bot is reviewed")
  }

  console.log("deleting a bot")
  await rpc("remove", { id: "suelto" })
  check(existsSync("/h/.config/opencode-bots/trash/suelto/bot.json"), "puts its folder aside")
  check(!!(await api("get", `/api/session/${chats.suelto}`)).time.archived, "and archives its chat")
  check((await rpc<{ id: string }>("create", { name: "Suelto", description: "" })).id === "suelto-2", "its identifier is not used again")
}
