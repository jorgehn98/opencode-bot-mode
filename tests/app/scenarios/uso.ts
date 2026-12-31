// The user's own day, in the window: install, create a bot, talk to it, keep sessions, configure it, share a
// skill, have General configure, and find everything the next day.
import { Database } from "bun:sqlite"
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { api, rpc, shell, startDesktop, until, type Desktop } from "../desktop"
import { prepareHome, put } from "../home"
import type { ModelRequest, startModel } from "../model"

function check(condition: unknown, what: string): asserts condition {
  if (!condition) throw new Error(`Expected ${what}`)
  console.log(`  ok  ${what}`)
}

export async function run({ model }: { model: ReturnType<typeof startModel> }) {
  prepareHome()
  put("/h/.config/opencode-bots/skills/propia/SKILL.md", "---\nname: propia\ndescription: SKILL_PROPIA\n---\nBody.\n")
  put("/h/.config/opencode-bots/skills/comun/SKILL.md", "---\nname: comun\ndescription: SKILL_COMUN\n---\nBody.\n")
  put("/h/.config/opencode-bots/opencode.json", { mcp: { servers: { propio: { type: "local", command: ["bun", "/plugin/tests/app/fixtures/mcp.ts"] } } } })
  put("/h/.config/opencode-bots/plugins/util.ts", `export default { id: "util", async setup() {} }`)
  await shell("mkdir -p /h/proyecto")
  await shell("opencode service start")
  let app = await startDesktop()
  let d = app.desktop
  await d.firstRun()

  const requestWith = (marker: string) =>
    until(`the model request for "${marker}"`, () =>
      model.requests.find(
        (r) => r.tools?.length && JSON.stringify(r.messages.findLast((m) => m.role === "user")).includes(marker),
      ),
    )
  const text = (request: ModelRequest) => JSON.stringify(request)
  async function say(message: string) {
    const prompt = await d.see("Prompt")
    await d.click(prompt.rect[0] + 40, prompt.rect[1] + 24)
    await d.type(message)
    // Until the composer has its model, the button does nothing.
    await d.see(/^(base|otro)$/)
    await d.press("Enviar")
    return requestWith(message.split(" ")[0]!)
  }
  const sessions = async (bot: string) =>
    (await api<any[]>("get", "/api/session?limit=200&parentID=null")).filter((s) => s.location.directory === `/h/.config/opencode-bots/bots/${bot}`)
  const session = (id: string) => api("get", `/api/session/${id}`)
  const idle = (id: string) => api("post", `/api/experimental/session/${id}/wait`)
  /** Sends a prompt through the service and waits for the turn. */
  async function ask(id: string, message: string) {
    await api("post", `/api/session/${id}/prompt`, { text: message })
    const request = await requestWith(message.split(" ")[0]!)
    await idle(id)
    return request
  }
  /** An item in the sidebar, which is at the left of the window. */
  const inSidebar = (label: string | RegExp) =>
    until(`${label} in the sidebar`, async () =>
      (await d.elements()).find((e) => e.rect[0] < 240 && (typeof label === "string" ? e.text === label : label.test(e.text))),
    )
  async function side(label: string | RegExp, button?: "secondary") {
    const element = await inSidebar(label)
    await d.click(element.rect[0] + 40, element.rect[1] + element.rect[3] / 2, button)
  }
  /** The one icon of the header, which shows the mode in front; with it already, there is nothing to press. */
  async function switchTo(mode: "Normal" | "Bots") {
    const name = `Cambiar a ${mode}`
    const other = `Cambiar a ${mode === "Bots" ? "Normal" : "Bots"}`
    const icon = await until("the mode's icon", async () => (await d.find(name)) ?? (await d.find(other)))
    if (icon.text !== name) return
    await d.press(name)
    await d.see(other)
  }
  /** What Home lists, which is right of the bots' column. */
  const listed = async () => (await d.elements()).filter((e) => e.rect[0] > 500).map((e) => e.text)
  const lists = (title: string, there = true) => until(`${title} ${there ? "on" : "off"} Home`, async () => (await listed()).includes(title) === there)
  /** Chooses the bot on Home; pressing the chosen one again would let it go. */
  async function choose(bot: string) {
    const field = `Buscar sesiones en ${bot}`
    if (!(await d.find(field))) await d.press(new RegExp(`^Sesiones de ${bot}(,|$)`))
    await d.see(field)
  }
  /** The "+" of a bot's row, which shows under the pointer. */
  async function newSessionOf(bot: string) {
    const row = await inSidebar(bot)
    await d.input({ type: "move", x: row.rect[0] + 40, y: row.rect[1] + row.rect[3] / 2 })
    await d.press(`Nueva sesión: ${bot}`)
    await d.see(`/h/.config/opencode-bots/bots/${bot.toLowerCase()}`)
  }
  /** Gives the bot's newest session a title of its own, to find it by. */
  async function retitle(bot: string, title: string) {
    const [newest] = (await sessions(bot)).sort((a, b) => b.time.created - a.time.created)
    await idle(newest.id)
    await api("patch", `/api/session/${newest.id}`, { title })
    return newest.id as string
  }
  async function settingsPage(page: string) {
    await d.press("Menú de OpenCode")
    await d.press("OpenCode", -1)
    await d.press("Archivo", -1)
    await d.press("Ajustes", -1)
    await d.press(page, -1)
  }

  /** A draft of the user's own project, still in Normal mode. */
  async function staysNormal(what: string) {
    await d.see("/h/proyecto")
    // Long enough for a change of mode to show.
    await Bun.sleep(800)
    check(!(await d.find("Kanban")) && (await d.find("/h/proyecto")), `${what}: still Normal, in its project`)
  }

  console.log("install, General and a new bot")
  const normal = await api("post", "/api/session", { location: { directory: "/h/proyecto" }, title: "Sesion normal" })
  await ask(normal.id, "NORMAL_UNO")
  await switchTo("Bots")
  check(!(await d.find("Cambiar a Bots")), "one icon switches the mode, and it offers the other one")
  await newSessionOf("General")
  check(text(await say("HOLA_GENERAL")).includes("Your name is General."), "General is there and answers as itself")
  const portada = await retitle("general", "Portada")
  await settingsPage("Bots")
  await d.press("Añadir bot")
  await d.type("Marketing")
  await d.see("Descripción")
  check(!(await d.find("Grupo")) && !(await d.find("Más ajustes")), "a new bot asks only its name and description")
  await d.press("Crear")
  await d.see("Volver a bots")
  await newSessionOf("Marketing")
  const projectOf = async (bot: string) =>
    (await api<any[]>("get", "/api/project")).find((p) => p.canonical === `/h/.config/opencode-bots/bots/${bot}`)
  await until("the bot's name on its project", async () => (await projectOf("marketing"))?.name === "Marketing")
  check((await projectOf("marketing")).icon.color && !(await sessions("marketing")).length, "a new bot's project is named and coloured before anything is sent")
  await d.shot("uso-01a-draft")
  check((await say("HOLA_MARKETING")).model === "base", "a new bot answers on OpenCode's model")
  const talk = await retitle("marketing", "Charla")
  await d.shot("uso-01-chat")

  console.log("sessions: pin, drag, unread, archive")
  for (const title of ["Uno", "Dos", "Tres"]) {
    const made = await api("post", "/api/session", { location: { directory: "/h/.config/opencode-bots/bots/marketing" }, title })
    await ask(made.id, `SESION_${title.toUpperCase()}`)
  }
  await side("Uno", "secondary")
  await d.press("Fijar")
  await side("Dos", "secondary")
  await d.press("Fijar")
  const rows = async () =>
    (await d.elements())
      .filter((e) => e.rect[0] < 240 && ["Charla", "Uno", "Dos", "Tres"].includes(e.text))
      .sort((a, b) => a.rect[1] - b.rect[1])
      .map((e) => e.text)
      // A row and its title both carry the name.
      .filter((title, i, all) => title !== all[i - 1])
      .join()
  await until("the pinned above the bots", async () => (await rows()) === "Uno,Dos,Tres,Charla")
  // By the middle of the row, to the other's place.
  const from = await inSidebar("Dos")
  const to = await inSidebar("Uno")
  const drag = { type: "drag", x: from.rect[0] + from.rect[2] / 2, y: from.rect[1] + from.rect[3] / 2, dx: 0, dur: 0.6 }
  await d.input({ ...drag, dy: to.rect[1] - from.rect[1] })
  await until("Dos above Uno", async () => (await rows()) === "Dos,Uno,Tres,Charla")
  check(true, "a pinned session is moved by dragging its row")
  await d.gone("SESION_DOS")
  check(true, "and the press that ends the drag opens nothing")
  // Held over the other's place, and then Escape.
  const held = await inSidebar("Uno")
  const [x, y] = [held.rect[0] + held.rect[2] / 2, held.rect[1] + held.rect[3] / 2]
  await d.input({ type: "down", x, y })
  for (let step = 1; step <= 6; step++) await d.input({ type: "move", x, y: y - step * 5 })
  await until("Uno over Dos while held", async () => (await rows()) === "Uno,Dos,Tres,Charla")
  await d.input({ type: "key", name: "Escape" })
  await d.input({ type: "up", x, y: y - 30 })
  await until("Uno back under Dos", async () => (await rows()) === "Dos,Uno,Tres,Charla")
  check(true, "and Escape in the middle of a drag leaves the order as it was")
  // At this width OpenCode's Home has a foot of its own under the bots' page.
  await d.press("Inicio")
  await d.call("window.resize", { width: 900, height: 850 })
  await Bun.sleep(1000)
  /** The bots' Automations, with none yet: it is drawn over Home, which OpenCode's own screen is not. */
  const botsAutomations = async () => {
    await d.see("Aún no hay automatizaciones")
    await d.see(/^Buscar sesiones en /)
  }
  await d.press("Automatizaciones", -1)
  await botsAutomations()
  check(true, "OpenCode's own way to Automations leads to the bots' one")
  await d.input({ type: "key", name: "[", ctrl: true })
  // Long enough for OpenCode's screen, were it in the history, to send back here.
  await Bun.sleep(1500)
  check(!(await d.find("Aún no hay automatizaciones")), "and going back leaves it, without being sent there again")
  await d.call("window.resize", { width: 1300, height: 850 })
  await Bun.sleep(1000)
  await switchTo("Normal")
  await d.press("Inicio")
  await Bun.sleep(1000)
  await d.press("Automatizaciones")
  await switchTo("Bots")
  await botsAutomations()
  check(true, "and so does switching to Bots with OpenCode's screen in front")
  await d.press("Inicio")
  await side("Uno")
  await d.see("SESION_UNO")
  check(true, "a press without moving opens it")
  const other = await api("post", "/api/session", { location: { directory: "/h/.config/opencode-bots/bots/general" }, title: "Cuatro" })
  await ask(other.id, "SESION_CUATRO")
  await api("patch", `/api/session/${other.id}`, { metadata: { bots: { bot: "general", pinned: 3 } } })
  await inSidebar("Cuatro")
  check(true, "and the pinned of two bots are together")
  await side("Tres", "secondary")
  await d.press("Marcar como leído")
  await side("Tres", "secondary")
  await d.press("Marcar como no leído")
  await d.shot("uso-02-pinned")
  // A press on the bot's row folds it, as a project's, and another unfolds it.
  await side("Marketing")
  await inSidebar(/^Marketing, .*Expandir$/)
  await d.gone("Charla")
  await d.shot("uso-02b-folded")
  await side("Marketing")
  await inSidebar("Marketing, Contraer")
  await inSidebar("Charla")
  check(true, "a folded bot says the state of its chats, and an unfolded one leaves it to them")
  await side("Tres")
  await side("Tres", "secondary")
  await d.see("Marcar como no leído")
  check(true, "opening a session marked as unread reads it")
  await d.press("Archivar", -1)
  await until("it leaves the sidebar", async () => !(await d.elements()).some((e) => e.text === "Tres"))
  await side("Inicio")
  await lists("Charla")
  await lists("Portada")
  check(!(await d.find(/^Buscar sesiones en (General|Marketing)$/)), "Home lists every bot's sessions, with none chosen")
  await choose("Marketing")
  await lists("Portada", false)
  await d.press(/^Sesiones de Marketing(,|$)/)
  await lists("Portada")
  check(true, "a press on a bot chooses it, and another lets it go")
  await d.press(/^Buscar sesiones/, -1)
  await d.type("Charla")
  await lists("Portada", false)
  await lists("Charla")
  await d.input({ type: "key", name: "a", ctrl: true })
  await d.input({ type: "key", name: "Backspace" })
  await lists("Portada")
  check(true, "what is typed on Home filters its list")
  await d.press("Añadir bot")
  await d.see("Descripción")
  await d.input({ type: "key", name: "Escape" })
  await d.gone("Descripción")
  check(true, "the + of the bots' header asks for a new one")
  await d.press("Kanban", -1)
  await d.see("Programadas")
  await side("Inicio")
  await d.press("Bandeja de entrada", -1)
  await d.see("Las sesiones que abran las automatizaciones y el Kanban aparecerán aquí")
  await side("Inicio")
  check(true, "Home's foot leads to the board and the inbox")
  await choose("Marketing")
  await d.press("Archivadas")
  await lists("Tres")
  await d.shot("uso-03-home-archived")
  await d.press(/^Sesiones de Marketing(,|$)/)
  await d.press("Archivadas")
  await lists("Tres")
  check(true, "the archived show of one bot, and of every one")
  await d.press("Desarchivar")
  await inSidebar("Tres")
  await d.press("Archivadas")
  check(true, "an archived session shows on Home and comes back")

  console.log("a bot's settings, a page of OpenCode's")
  const botFile = () => JSON.parse(readFileSync("/h/.config/opencode-bots/bots/marketing/bot.json", "utf8"))
  const commonFile = () => JSON.parse(readFileSync("/h/.config/opencode-bots/common/common.json", "utf8"))
  const text_ = (path: string) => (existsSync(path) ? readFileSync(path, "utf8") : "")
  /** The last on screen with that text and role: the page is after the sidebar and Settings' own list. */
  const element = (label: string | RegExp, role?: string) =>
    until(`${role ?? ""} ${label} on the page`, async () =>
      (await d.elements()).findLast(
        (e) => e.rect[2] > 0 && (!role || e.role === role) && (typeof label === "string" ? e.text === label : label.test(e.text)),
      ),
    )
  async function tap(label: string | RegExp, role?: string) {
    const found = await element(label, role)
    await d.click(found.rect[0] + found.rect[2] / 2, found.rect[1] + found.rect[3] / 2)
  }
  const key = (name: string, mods: object = {}) => d.input({ type: "key", name, ...mods })
  /** Replaces what a field says, and leaves it. */
  async function write(label: string, value: string) {
    await tap(label, "textbox")
    await key("a", { ctrl: true })
    await d.type(value)
    // A blank point of the page's header.
    await d.click(900, 40)
  }

  // Asked from the menu with another bot's chat in front.
  await side("Portada")
  await d.see("HOLA_GENERAL")
  await side("Marketing", "secondary")
  await d.press("Ajustes del bot")
  await d.see("Volver a bots")
  check(await element("Modelo"), "the menu opens the bot's own page in Settings")
  await d.shot("uso-41-bot")

  console.log("in a wide window, as a project's page")
  /** Where a row of the page starts, and how far left of it the way back is. */
  const column = async () => (await element("Haz clic para cargar una imagen.")).rect[0]
  const backFrom = async () => (await column()) - (await element("Volver a bots", "button")).rect[0]
  await d.call("window.resize", { width: 1920, height: 1000 })
  await until("the menu beside the page", async () => (await backFrom()) > 200)
  await d.shot("uso-49-wide")
  // A project's card starts at this height with nothing over it, and a blank point of its first row is here.
  const image = await d.screen("uso-49a-card-top")
  check(image(1250, 115).join() === image(1250, 132).join(), "the top of the card is clean, as a project's")
  // The first with that name right of the sidebar: its field, further down, says it too.
  const titled = async () => (await d.elements()).find((e) => e.rect[0] > 500 && e.rect[2] > 0 && e.text === "Marketing")!.rect[1]
  const title = await titled()
  const name = (await element("Haz clic para cargar una imagen.")).rect[1]
  // One of Settings' own rows is under this point.
  await d.click((await element("Volver a bots", "button")).rect[0] + 40, 330)
  await Bun.sleep(600)
  check(await element("Modelo", "button"), "a press on the menu does not reach Settings' own under it")
  await d.input({ type: "wheel", x: 1100, y: 500, dx: 0, dy: -200 })
  await until("the page scrolled", async () => (await element("Haz clic para cargar una imagen.")).rect[1] < name - 50)
  check(title < 100 && Math.abs((await titled()) - title) < 2, "the bot's name stays at the top while the page scrolls")
  await tap("Extensiones", "tab")
  await element("MCP", "tab")
  await d.shot("uso-49b-wide-extensions")
  await tap("General", "tab")
  await element("Modelo", "button")
  await d.call("window.resize", { width: 1647, height: 1000 })
  await until("the way back inside the page again", async () => Math.abs(await backFrom()) < 60)
  check(true, "its menu is Settings' own place in a wide window, and inside the page in a narrower one")

  await d.call("window.resize", { width: 1300, height: 1700 })
  await write("Descripción", "DESCRIPCION_DE_MARKETING")
  await until("the description", () => botFile().description === "DESCRIPCION_DE_MARKETING")
  await write("Nombre", "Mercadotecnia")
  await until("the name", () => botFile().name === "Mercadotecnia")
  await write("Nombre", "Marketing")
  await until("the name back", () => botFile().name === "Marketing")
  check(true, "each text is saved on leaving its field")
  // Still in the field when the page goes.
  await tap("Descripción", "textbox")
  await key("a", { ctrl: true })
  await d.type("SIN_SALIR_DEL_CAMPO")
  await tap("Volver a bots", "button")
  await until("what was being typed", () => botFile().description === "SIN_SALIR_DEL_CAMPO")
  await tap("Marketing", "button")
  await element("Modelo", "button")
  check(true, "and on leaving the page with the keyboard still in it")
  put("/h/.config/opencode-bots/bots/marketing/MEMORY.md", "ESCRITO_POR_EL_BOT")
  await write("Identidad (SOUL.md)", "SOUL_DE_MARKETING")
  await until("SOUL.md", () => text_("/h/.config/opencode-bots/bots/marketing/SOUL.md") === "SOUL_DE_MARKETING")
  check(text_("/h/.config/opencode-bots/bots/marketing/MEMORY.md") === "ESCRITO_POR_EL_BOT", "saving does not undo what the bot wrote")
  await write("Memoria (MEMORY.md)", "RECUERDA_ESTO")
  await until("MEMORY.md", () => text_("/h/.config/opencode-bots/bots/marketing/MEMORY.md") === "RECUERDA_ESTO")

  // A solid red square.
  writeFileSync("/h/icono.png", Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==", "base64"))
  const picker = async (paths: string[]) => {
    await until("the file picker", async () => (await d.call("tree")).tree.fileDialog)
    await d.input({ type: "file-dialog", paths })
  }
  await tap("Elegir imagen", "button")
  await picker(["/h/icono.png"])
  await until("the image on the project", async () => (await projectOf("marketing")).icon?.override?.startsWith("data:image/png;base64,"))
  await d.see("Quitar la imagen")
  check(await element("verde", "button"), "the colour stays in sight with an image")
  await d.shot("uso-04c-icon")
  check(true, "an image is chosen as the bot's icon")
  await tap("Quitar la imagen", "button")
  await until("the letter back", async () => !(await projectOf("marketing")).icon?.override)
  await tap("gris", "button")
  await until("the grey", async () => (await projectOf("marketing")).icon.color === "gray")
  await tap("verde", "button")
  await until("the colour", async () => (await projectOf("marketing")).icon.color === "green")
  check(true, "and removed; its letter takes the colour chosen")

  const own = "/h/.config/opencode-bots/bots/marketing"
  await element("~/.config/opencode-bots/bots/marketing")
  check(true, "a new bot's working folder is its own, by its path")
  await tap("Carpeta de trabajo", "button")
  await picker(["/h/proyecto"])
  await until("the working folder", () => botFile().workdir === "/h/proyecto")
  await element("~/proyecto")
  await tap("Carpeta de trabajo", "button")
  await picker([own])
  await until("its own folder again", () => !botFile().workdir)
  await element("~/.config/opencode-bots/bots/marketing")
  check(true, "pressing the path changes it, and choosing its own goes back")

  console.log("its model, on a panel beside its row")
  const row = await element("Modelo", "button")
  await tap("Modelo", "button")
  const panel = await element("Buscar modelos", "textbox")
  check(panel.rect[1] > row.rect[1] && panel.rect[1] < row.rect[1] + 80, "the panel opens beside the row, in Settings")
  check(!(await d.find("Predeterminado")) && !(await d.find("Volver al predeterminado")), "no word nor button for the default")
  await d.shot("uso-42-model-panel")
  await tap(/^base, /, "option")
  await until("the model on the bot", () => botFile().model?.id === "base")
  check(botFile().model.variant === "medium", "choosing the one already shown keeps it for the bot")
  await d.type("otr")
  await until("only what is searched", async () => !(await d.elements()).some((e) => e.role === "option" && e.text.startsWith("base")))
  await tap(/^otro, /, "option")
  await until("the other model", () => botFile().model?.id === "otro")
  await tap("High", "button")
  await until("its effort", () => botFile().model?.variant === "high")
  await key("Escape")
  await d.gone("Buscar modelos")
  await element("Falso / otro High")
  check((await session(talk)).model.id === "base", "the model and effort chosen are the bot's, and leave its sessions as they were")
  await tap("Modelo", "button")
  // What the row of a model shows is what pressing it keeps: the effort carries over.
  const base = await element(/^base, /, "option")
  check(
    (await d.elements()).some((e) => e.text === "High" && e.rect[1] >= base.rect[1] && e.rect[1] < base.rect[1] + base.rect[3]),
    "a row of the panel shows the effort it would keep",
  )
  await key("Escape")
  await d.shot("uso-43-model-chosen")

  console.log("its extensions")
  put("/h/.config/opencode-bots/bots/marketing/.agents/skills/de-obra/SKILL.md", "---\nname: de-obra\ndescription: SKILL_OBRA\n---\nBody.\n")
  await tap("Extensiones", "tab")
  await tap("Habilidades", "tab")
  await element(/^Carpeta de trabajo/, "button")
  for (const section of ["Activadas en este bot", "Compartido con todos los bots", "Disponibles"]) await element(section, "button")
  check(!(await d.find("Compartido con su grupo")), "each level has its section, and a bot without a group none for it")
  check(!(await d.elements()).some((e) => e.role === "switch") && !(await d.find("de-obra")), "and all start folded")
  await d.shot("uso-04e-folded")
  await tap("Activadas en este bot", "button")
  await element("Aún no hay habilidades activadas.")
  check(true, "an empty one says so once unfolded")
  put("/h/.config/opencode-bots/skills/de-obra/SKILL.md", "---\nname: de-obra\ndescription: SKILL_REPETIDA\n---\nBody.\n")
  await until("the repeated skill", async () => (await rpc<any>("library")).skills.some((path: string) => path.endsWith("/de-obra")))
  await tap(/^Carpeta de trabajo/, "button")
  await tap("Disponibles", "button")
  await element("propia", "switch")
  await Bun.sleep(1000)
  check((await d.elements()).filter((e) => e.text === "de-obra").length === 1, "one of its folder with the name of another shows once")
  await shell("rm -r /h/.config/opencode-bots/skills/de-obra")
  await element("de-obra")
  check(!(await d.elements()).some((e) => e.role === "switch" && e.text === "de-obra"), "those of its folder show without a switch")
  await d.shot("uso-04b-folder-skills")
  await tap("propia", "switch")
  await until("the skill on the bot", () => botFile().tools?.skills?.includes("/h/.config/opencode-bots/skills/propia"))
  await element("Activadas en este bot")
  check(true, "a switch gives it to this bot")
  await d.shot("uso-04-extensions")
  await tap("propia", "switch")
  await until("the skill off the bot", () => !botFile().tools?.skills?.length)
  await tap("propia", "switch")
  await until("the skill back", () => botFile().tools?.skills?.includes("/h/.config/opencode-bots/skills/propia"))
  check(true, "and takes it away")
  await tap("MCP", "tab")
  // The words for skills are others: with these the page is already the one of MCP servers.
  await element("Activados en este bot", "button")
  await until("no switch left", async () => !(await d.elements()).some((e) => e.role === "switch" && e.rect[2] > 0))
  check(true, "going to another kind folds them all again")
  await tap("Activados en este bot", "button")
  await element("Aún no hay MCP activados.")
  await tap("Disponibles", "button")
  await element("propio", "switch")
  check(!(await d.find("decoy")), "the MCP servers offered are those of ~/.config/opencode-bots, not the user's")
  await element("Se añaden en mcp.servers de ~/.config/opencode-bots/opencode.json.")
  await d.shot("uso-04a-connectors")

  console.log("the dot of an MCP server")
  const defined = "/h/.config/opencode-bots/opencode.json"
  const before = readFileSync(defined, "utf8")
  const late = (then: string) => ({ type: "local", command: ["sh", "-c", `sleep 6; ${then}`] })
  const fixture = "exec bun /plugin/tests/app/fixtures/mcp.ts"
  const servers = JSON.parse(before).mcp.servers
  // With the page open: one that takes a while to connect, and one that fails until a file is there.
  put(defined, { mcp: { servers: { ...servers, lento: late(fixture), roto: late(`test -f /h/arreglado && ${fixture}`) } } })
  await element("roto", "switch")
  /** The colour of the dot before a server's name, as OpenCode names its states. */
  const dot = async (name: string) => {
    const [x, y, , height] = (await d.elements()).find((e) => e.text === name && e.role !== "switch")!.rect
    const [r, g, b] = (await d.screen("uso-04d-dot"))(x - 11, y + height / 2)
    return g > r + 40 ? "green" : r > g + 40 && r > b + 40 ? "red" : "grey"
  }
  const turns = (name: string, colour: string) => until(`the dot of ${name} to turn ${colour}`, async () => (await dot(name)) === colour)
  check((await dot("lento")) === "grey", "a server still connecting has no colour")
  await turns("lento", "green")
  check(true, "and turns green when it connects, with the page open")
  await turns("roto", "red")
  check(true, "one that fails turns red")
  put("/h/arreglado", "")
  await shell(`opencode api post '/api/experimental/mcp/roto/connect?location%5Bdirectory%5D=%2Fh%2F.config%2Fopencode-bots'`)
  await turns("roto", "green")
  check(true, "and green when it recovers")
  put(defined, before)
  await until("the two to leave", async () => !(await d.find("roto")))
  await tap("Plugins", "tab")
  await tap("Disponibles", "button")
  await element("util", "switch")
  check(!(await d.find("decoy-plugin")), "and so are the plugins")
  await d.shot("uso-04b-plugins")

  console.log("for all bots, and groups")
  await tap("Volver a bots", "button")
  await element("Para todos los bots")
  check(await element("Ajustes de los bots"), "the list carries its description")
  await d.shot("uso-05-list")
  const at = async (label: string) => (await element(label)).rect[1]
  check((await at("Grupos")) < (await at("Para todos los bots")) && (await at("Para todos los bots")) < (await at("Extensiones")), "bots, groups, what all share and extensions, in that order")
  await write("Reglas de todos los bots (AGENTS.md)", "REGLA_PARA_TODOS")
  await until("the common rules", () => text_("/h/.config/opencode-bots/common/AGENTS.md").includes("REGLA_PARA_TODOS"))
  await tap("Compactación", "combobox")
  await tap("Al 70 % del contexto")
  await until("the compaction", () => commonFile().compaction === 70)
  await tap("Compactación", "combobox")
  await tap("Al 60 % del contexto")
  await until("the compaction back", () => commonFile().compaction === 60)
  await tap("Habilidades", "tab")
  await tap("Disponibles", "button")
  await tap("comun", "switch")
  await until("the skill on every bot", () => commonFile().tools?.skills?.includes("/h/.config/opencode-bots/skills/comun"))
  check(true, "rules, compaction and a skill are set for every bot")
  await d.press("Apariencia", -1)
  await d.gone("Para todos los bots")
  // OpenCode takes a moment to tell of the page, and a window at rest until the pointer moves.
  await Bun.sleep(3000)
  await d.input({ type: "move", x: 900, y: 700 })
  await Bun.sleep(1000)
  await d.press("Bots", -1)
  await element("Para todos los bots")
  await until("no switch of a skill", async () => !(await d.elements()).some((e) => e.role === "switch" && e.rect[2] > 0 && e.text === "propia"))
  await element("Disponibles", "button")
  check(true, "and its sections are folded again after another page of Settings")

  await tap("Nuevo grupo", "button")
  await element("Crear", "button")
  await d.type("Empresa")
  await tap("Crear", "button")
  await element("Reglas del grupo (AGENTS.md)", "textbox")
  await write("Reglas del grupo (AGENTS.md)", "REGLA_EMPRESA")
  await until("the group's rules", () => text_("/h/.config/opencode-bots/groups/empresa/AGENTS.md").includes("REGLA_EMPRESA"))
  await d.shot("uso-06-group")
  check(!(await d.find("Compartido con todos los bots")), "a group is made and entered, with its rules")
  await tap("Extensiones", "tab")
  await element("Compartido con todos los bots", "button")
  check(!(await d.find("Reglas del grupo (AGENTS.md)")), "its extensions are apart, as a bot's")
  await d.shot("uso-06f-group-extensions")
  await d.call("window.resize", { width: 1920, height: 1000 })
  await until("the group's menu beside the page", async () => {
    const [back, section] = [await element("Volver a bots", "button"), await element("Disponibles", "button")]
    return section.rect[0] - back.rect[0] > 200
  })
  await element("General", "tab")
  await d.shot("uso-49c-wide-group")
  await d.call("window.resize", { width: 1300, height: 1700 })
  await until("the way back inside the page", async () => {
    const [back, section] = [await element("Volver a bots", "button"), await element("Disponibles", "button")]
    return section.rect[0] - back.rect[0] < 60
  })

  await tap("Volver a bots", "button")
  await tap("Marketing", "button")
  await element("Modelo", "button")
  await tap("Sin grupo")
  await tap("Empresa")
  await until("the group on the bot", () => botFile().group === "empresa")
  check(true, "its group is chosen in its settings")
  await tap("Extensiones", "tab")
  await tap("Habilidades", "tab")
  await tap("Compartido con todos los bots")
  await tap("comun", "switch")
  await until("the shared one off", () => botFile().without?.skills?.includes("/h/.config/opencode-bots/skills/comun"))
  check(commonFile().tools.skills.includes("/h/.config/opencode-bots/skills/comun"), "a shared one is turned off for this bot alone")
  await d.shot("uso-06b-shared")
  await tap("comun", "switch")
  await until("the shared one on", () => !botFile().without?.skills?.length)
  await tap("General", "tab")
  await tap("Empresa")
  await tap("Sin grupo")
  await until("out of the group", () => !botFile().group)
  await tap("Volver a bots", "button")
  await tap("General", "button")
  await tap("Extensiones", "tab")
  await tap("Habilidades", "tab")
  await element("Compartido con todos los bots")
  check(!(await d.elements()).some((e) => e.role === "switch" && e.text === "comun"), "another bot's shared ones start folded")

  await tap("Volver a bots", "button")
  await tap("Empresa", "button")
  await element("Aún no hay bots en este grupo")
  await rpc("update", { id: "marketing", group: "empresa" })
  await element("Marketing", "button")
  await d.shot("uso-06e-members")
  await tap("Marketing", "button")
  await element("Modelo", "button")
  await tap("Volver a bots", "button")
  await element("Para todos los bots")
  await rpc("update", { id: "marketing", group: null })
  await tap("Empresa", "button")
  check(true, "a group lists its bots, which open their own page")
  await write("Nombre", "Estudio")
  const groupFile = () => JSON.parse(text_("/h/.config/opencode-bots/groups/empresa/group.json") || "{}")
  await until("the group's name", () => groupFile().name === "Estudio")
  await tap("Extensiones", "tab")
  await tap("Habilidades", "tab")
  await tap("Disponibles", "button")
  await tap("propia", "switch")
  await until("the skill on the group", () => groupFile().tools?.skills?.includes("/h/.config/opencode-bots/skills/propia"))
  await tap("Activadas en este grupo", "button")
  await tap("propia", "switch")
  await until("the skill off the group", () => !groupFile().tools?.skills?.length)
  await tap("Plugins", "tab")
  await tap("Disponibles", "button")
  await element("util", "switch")
  check(true, "a group is given plugins too")
  await tap("Habilidades", "tab")
  await tap("Disponibles", "button")
  await tap("propia", "switch")
  await until("the skill on the group again", () => groupFile().tools?.skills?.length)
  await tap("Activadas en este grupo", "button")
  const everyone = (to: "add" | "remove") =>
    rpc("assign", { item: { kind: "skills", ref: "/h/.config/opencode-bots/skills/propia" }, [to]: { common: true } })
  await everyone("add")
  const switches = async () => (await d.elements()).filter((e) => e.role === "switch" && e.text === "propia").length
  await until("no switch for it on the group", async () => !(await switches()))
  await tap("Compartido con todos los bots")
  await until("it among the shared ones", async () => (await d.elements()).filter((e) => e.text === "propia").length === 1)
  check(!(await switches()) && groupFile().tools.skills.length === 1, "what every bot gets shows once, and stays in the group's file")
  await d.shot("uso-06d-group-shared")
  await everyone("remove")
  await element("propia", "switch")
  await tap("propia", "switch")
  await until("the skill off the group again", () => !groupFile().tools?.skills?.length)
  check(true, "and is the group's again once it is no longer everyone's")
  await tap("General", "tab")
  await write("Nombre", "x".repeat(61))
  await element("Escribe un nombre de 60 caracteres como máximo.")
  await tap("Eliminar…", "button")
  await element("Eliminar", "button")
  await d.shot("uso-06c-group-delete")
  await tap("Eliminar", "button")
  await until("the group deleted", () => !existsSync("/h/.config/opencode-bots/groups/empresa"))
  await element("Para todos los bots")
  check(true, "a group is renamed, given a skill and deleted")
  await Bun.sleep(1000)
  check(!(await d.find("Este bot ya no existe.")), "and a name it did not take is not saved again once deleted")
  await tap("Marketing", "button")
  await d.call("window.resize", { width: 1300, height: 850 })

  await tap("Volver a la aplicación", "button")
  await side("Charla")
  const edited = text(await say("SIGUIENTE"))
  await idle(talk)
  await d.shot("uso-45-chat-after")
  check(edited.includes("SOUL_DE_MARKETING") && edited.includes("SKILL_PROPIA"), "its identity and skill reach the next message")


  console.log("from Settings")
  await settingsPage("Bots")
  await element("Buscar bots", "textbox")
  await tap("Buscar bots", "textbox")
  await d.type("mark")
  await until("only Marketing", async () => !(await d.elements()).some((e) => e.rect[0] > 500 && e.role === "button" && e.text === "General"))
  check(await element("Marketing", "button"), "the bots are searched")
  await d.shot("uso-05b-search")
  // The × at the end of the search.
  const field = await element("Buscar bots", "textbox")
  await d.click(field.rect[0] + field.rect[2] + 20, field.rect[1] + field.rect[3] / 2)
  await element("General", "button")
  await until("the search emptied", async () => (await d.elements()).some((e) => e.rect[0] > 500 && e.role === "button" && e.text === "General"))
  check(true, "and the search is emptied from its end")
  await tap("Añadir bot", "button")
  await element("Crear", "button")
  await d.type("Soporte")
  await tap("Crear", "button")
  await element("Volver a bots", "button")
  await element("Soporte")
  check(existsSync("/h/.config/opencode-bots/bots/soporte/bot.json"), "a bot is added from Settings, which goes into it")
  await tap("Volver a bots", "button")
  await element("Buscar bots", "textbox")
  writeFileSync("/h/.config/opencode-bots/bots/soporte/bot.json", "{ not json")
  await tap("Soporte", "button")
  await element(/^Este bot no se puede usar/)
  check(true, "a bot that cannot be read says so")
  await rpc("remove", { id: "soporte" })
  await rpc("create", { name: "Fugaz", description: "" })
  await tap("Fugaz", "button")
  await tap("Extensiones", "tab")
  await tap("Habilidades", "tab")
  await tap("Disponibles", "button")
  await element("propia", "switch")
  await rpc("remove", { id: "fugaz" })
  await element("Añadir bot", "button")
  await element("Para todos los bots")
  await until("no switch of a skill", async () => !(await d.elements()).some((e) => e.role === "switch" && e.rect[2] > 0 && e.text === "propia"))
  check(true, "one deleted while it is looked at leaves the list, whole and folded")

  console.log("a page is entered at its top")
  await rpc("group", { name: "Arriba" })
  await element("Buscar bots", "textbox")
  const back = async () => (await element("Volver a bots", "button")).rect[1]
  const scroll = () => d.input({ type: "wheel", x: 900, y: 500, dx: 0, dy: -150 })
  const scrolled = async () => {
    await scroll()
    await until("the page scrolled", async () => (await element("Nuevo grupo", "button")).rect[1] < 200)
  }
  await scrolled()
  await tap("Marketing", "button")
  await element("Modelo", "button")
  await until("the bot's page from its top", async () => (await back()) > 100)
  await d.shot("uso-46-bot-top")
  await scroll()
  await until("the bot's page scrolled", async () => (await back()) < 60)
  await tap("Extensiones", "tab")
  await until("its extensions from the top", async () => (await back()) > 100)
  await scroll()
  await tap("Volver a bots", "button")
  await until("the list from its top", async () => (await element("Nuevo grupo", "button")).rect[1] > 200)
  await scrolled()
  await tap(/^Arriba/, "button")
  await element("Reglas del grupo (AGENTS.md)", "textbox")
  await until("the group's page from its top", async () => (await back()) > 100)
  await d.shot("uso-47-group-top")
  check(true, "entering a bot, a group, a tab or the list starts at the top")
  await tap("Volver a bots", "button")
  await element("Buscar bots", "textbox")
  await tap("Volver a la aplicación", "button")
  await side("Charla")

  const automations = "/api/experimental/automation"
  console.log("General configures by editing files")
  await side("Portada")
  await d.see("HOLA_GENERAL")
  await say(`CREA DIRECT write ${JSON.stringify({ path: "/h/.config/opencode-bots/bots/finanzas/bot.json", content: '{"name":"Finanzas"}' })}`)
  await inSidebar("Finanzas")
  check(existsSync("/h/.config/opencode-bots/bots/finanzas/opencode.json"), "the new bot shows, with its isolation written")

  console.log("an errand")
  await say(`ENCARGA DIRECT delegate ${JSON.stringify({ bot: "finanzas", prompt: "HAZ_EL_BALANCE" })}`)
  await requestWith("General:\\n\\nHAZ_EL_BALANCE")
  await d.see("Finanzas")
  await d.shot("uso-18-errand-sent")
  await side("HAZ_EL_BALANCE")
  await d.see(/General:/)
  await d.shot("uso-19-errand-session")
  check(true, "the errand is a session of the bot that works, with what was asked and answered")
  await side("Portada")

  console.log("automations and the inbox")
  await side("Automatizaciones")
  await d.see("Aún no hay automatizaciones")
  await d.shot("uso-11-automations-empty")
  await d.press("Crear una automatización")
  await d.see("/h/.config/opencode-bots/bots/general")
  await d.see(/^\/automation /)
  await d.shot("uso-12-automation-new")
  await d.press("Enviar")
  check(text(await requestWith("Manage this project's automations.")).includes("automation"), "a new automation is asked for in a session of General, with OpenCode's command written")
  await idle((await sessions("general")).sort((a, b) => b.time.created - a.time.created)[0].id)
  // The command again, with what the fake model is to do with it.
  const daily = { name: "Parte diario", trigger: { type: "cron", cron: "0 9 * * *" }, action: { type: "code", code: "await tools.bots.new_session(input.args); return", args: { title: "Parte diario", prompt: "PARTE_DEL_DIA" } } }
  const composer = await d.see("Prompt")
  await d.click(composer.rect[0] + 40, composer.rect[1] + 24)
  await d.type(`/automation DIRECT execute ${JSON.stringify({ code: `return await tools.automation.create(${JSON.stringify(daily)})` })}`)
  await d.press("Enviar")
  await until("the automation", async () => (await api<any[]>("get", automations)).length === 1)
  check((await api<any[]>("get", automations))[0].directory.endsWith("/bots/general"), "and the bot makes it with its tool")
  await side("Automatizaciones")
  await d.see("Ejecutar ahora")
  await d.see("Todos los días a las 9:00")
  await d.press("Ejecutar ahora")
  await requestWith("PARTE_DEL_DIA")
  await until("the run", async () => (await api<any[]>("get", automations))[0].lastRunAt)
  await d.shot("uso-13-automations")
  await d.press("Editar", -1)
  await d.see("Editar automatización")
  await d.shot("uso-14-automation-edit")
  await d.type(" nuevo")
  await d.press("Guardar", -1)
  const saved = async () => (await api<any[]>("get", automations))[0]
  await until("the new name", async () => (await saved())?.name === "Parte diario nuevo")
  check((await saved()).action.args.title === "Parte diario nuevo", "it is edited from the screen")
  await d.press("Pausar")
  await until("it paused", async () => (await saved()).status === "paused")
  await d.press("Reanudar")
  await until("it resumed", async () => (await saved()).status === "active")
  await d.press("Eliminar")
  await d.press("Eliminar", -1)
  await until("it deleted", async () => !(await saved()))
  check(true, "paused, resumed and deleted")
  // One saved from the screen with a working folder shows as it was written.
  await api("post", automations, {
    sessionID: portada,
    name: "Guion",
    trigger: { type: "cron", cron: "0 9 * * *" },
    action: { type: "shell", command: "cd '/h/proyecto' || exit 1 # workdir\necho en_$PWD" },
  })
  await side("Inicio")
  await side("Automatizaciones")
  await d.see("echo en_$PWD")
  check(!(await d.elements()).some((e) => e.text.includes("# workdir")), "an earlier script shows as written")
  await d.press("Nueva automatización")
  await d.see("/h/.config/opencode-bots/bots/general")
  await d.see(/^\/automation /)
  check(true, "and the + of the list asks for another of the bot of the chosen one")
  await side("Automatizaciones")
  await d.press("Eliminar")
  await d.press("Eliminar", -1)
  await until("it deleted", async () => !(await saved()))
  await side("Bandeja de entrada")
  await d.see("Parte diario")
  await d.shot("uso-15-inbox")
  await d.press("Parte diario", -1)
  await d.see("Parte diario")
  await say("CONTESTO_AL_PARTE")
  await side("Bandeja de entrada")
  await d.see("Las sesiones que abran las automatizaciones y el Kanban aparecerán aquí")
  check(true, "a session of the inbox is answered and leaves it")
  const run = await api("post", automations, {
    sessionID: portada,
    name: "Otra",
    trigger: { type: "cron", cron: "0 9 * * *" },
    action: { type: "code", code: "await tools.bots.new_session(input.args); return", args: { title: "Otra", prompt: "OTRA" } },
  })
  await api("post", `${automations}/${run.id}/run`)
  await requestWith("OTRA")
  await api("delete", `${automations}/${run.id}`)
  const another = (await rpc<any>("sessions")).sessions.find((s: any) => s.title === "Otra").id
  await idle(another)
  await api("patch", `/api/session/${another}`, { archived: true })
  await side("Inicio")
  await choose("General")
  await d.press("Archivadas")
  await d.press("Desarchivar")
  await until("it stays out of the archive and of the inbox", async () => {
    const taken = await session(another)
    return !taken.time.archived && taken.metadata.bots.replied
  })
  await d.press("Archivadas")
  check(true, "one taken back from the archive is the user's")
  await side("Inicio")

  console.log("the board")
  const card = async (title: string) => (await rpc<any>("cards")).cards.find((c: any) => c.title === title)
  /** Which of the five columns a card is drawn in. */
  const drawnIn = async (title: string) => {
    const elements = (await d.elements()).filter((e) => e.rect[0] > 240)
    const found = elements.find((e) => e.text === title && e.role === "button")
    if (!found) return
    const names = ["Programadas", "En cola", "En curso", "Te necesitan", "Hechas"]
    return names.findLast((name) => elements.some((e) => e.text === name && e.rect[0] <= found.rect[0]))
  }
  const moves = (title: string, to: string) => until(`${title} in ${to}`, async () => (await drawnIn(title)) === to, 40000)
  /** Types into the field under a label. */
  const into = async (label: string, value: string) => {
    const element = await d.see(label)
    await d.click(element.rect[0] + 40, element.rect[1] + element.rect[3] + 20)
    await d.type(value)
  }
  const openCard = async (title: string) => {
    await d.press(title)
    await d.see("Comentario")
  }
  const comment = async (value: string) => {
    await into("Comentario", value)
    await d.press("Enviar")
  }
  await side("Kanban")
  await d.see("Te necesitan")
  await d.shot("uso-20-kanban-empty")
  await d.press("Crear una tarjeta")
  await d.see("Qué hay que hacer")
  await d.type("Publicar la web")
  await into("Descripción", "DESPACIO MONTAR")
  await d.shot("uso-21-card-new")
  await d.press("Crear")
  await moves("Publicar la web", "En curso")
  await d.shot("uso-22-kanban-working")
  await moves("Publicar la web", "Te necesitan")
  check(true, "a card created on the board moves from in progress to needing the user")
  await openCard("Publicar la web")
  await d.see(/^RESPUESTA \d+$/)
  await d.shot("uso-22b-card-needs")
  check(true, "and shows what its bot last wrote")
  await comment("DESPACIO REVISA")
  await requestWith("REVISA")
  await d.see("DESPACIO REVISA")
  await d.press("Cerrar", -1)
  await moves("Publicar la web", "En curso")
  await moves("Publicar la web", "Te necesitan")
  check(true, "a comment reaches its bot, which goes on")
  await openCard("Publicar la web")
  await comment(`DIRECT card ${JSON.stringify({ action: "done", text: "Publicada" })}`)
  await d.press("Cerrar", -1)
  await moves("Publicar la web", "Hechas")
  await idle((await card("Publicar la web")).session)
  await d.press("Publicar la web")
  await d.see("Terminada")
  await comment("DESPACIO CAMBIA_EL_TITULO")
  await d.press("Cerrar", -1)
  await moves("Publicar la web", "En curso")
  await moves("Publicar la web", "Te necesitan")
  check(true, "a finished one is reopened with a comment")
  await rpc("saveCard", { title: "Revisar precios", description: "", bot: "general", at: "2099-01-02 09:00" })
  const published = (await card("Publicar la web")).id
  await rpc("saveCard", { title: "Avisar a los clientes", description: "", bot: "marketing", waitsFor: published })
  const invoice = `DIRECT card ${JSON.stringify({ action: "done", text: "Factura enviada" })}`
  await rpc("saveCard", { title: "Factura", description: invoice, bot: "finanzas" })
  await moves("Revisar precios", "Programadas")
  await moves("Avisar a los clientes", "En cola")
  await moves("Factura", "Hechas")
  await d.shot("uso-23-kanban")
  await openCard("Publicar la web")
  await d.shot("uso-24-card")
  await d.press("Editar", -1)
  await d.see("Editar la tarjeta")
  await d.shot("uso-25-card-edit")
  await d.press("Cancelar")
  await openCard("Publicar la web")
  await d.press("Abrir la sesión")
  await d.see(/CAMBIA_EL_TITULO/)
  check(true, "its bot's session is opened from the card")
  await side("Bandeja de entrada")
  await d.see("Publicar la web")
  await d.shot("uso-26-inbox-cards")
  await side("Automatizaciones")
  await d.see("Aún no hay automatizaciones")
  check(true, "the card's session is in the inbox, and its alarm is not among the automations")
  // One at work there says nothing on the menu; the column of the board does.
  const inboxMark = async () => {
    const row = await inSidebar("Bandeja de entrada")
    const screen = await d.screen("uso-26b-inbox-mark")
    let painted = 0
    for (let x = 205; x < 232; x++)
      for (let y = row.rect[1]; y < row.rect[1] + row.rect[3]; y++) {
        const [r, g, b] = screen(x, Math.floor(y))
        if (Math.max(r, g, b) - Math.min(r, g, b) > 60) painted++
      }
    return painted
  }
  await idle((await card("Publicar la web")).session)
  await side("Inicio")
  for (const row of (await rpc<any>("sessions")).sessions.filter((s: any) => s.inbox && s.unseen))
    await api("post", `/api/session/${row.id}/view`, { idle: row.idle })
  await until("nothing left on the inbox's mark", async () => !(await inboxMark()))
  await rpc("saveCard", { title: "Lenta", description: "DESPACIO LENTA", bot: "general" })
  await requestWith("Card «Lenta»")
  await Bun.sleep(1000)
  check(!(await inboxMark()), "a session at work does not show on the inbox's mark")
  await until("its dot once it ends", inboxMark, 40000)
  check(true, "and its answer does, with its dot")
  // Out of the way of what follows: its session is archived with it.
  await rpc("removeCard", { id: (await card("Lenta")).id })

  await side("Kanban")
  await openCard("Revisar precios")
  await d.press("Eliminar")
  await d.see("¿Eliminar la tarjeta «Revisar precios»?")
  await d.shot("uso-27-card-delete")
  await d.press("Eliminar", -1)
  await until("it deleted", async () => !(await card("Revisar precios")))
  await d.gone("Revisar precios")
  check(!(await api<any[]>("get", automations)).length, "a card is deleted from its record, with its alarm")
  await side("Inicio")

  console.log("modes and names")
  await side("Marketing", "secondary")
  await d.press("Renombrar")
  await d.type(" Digital")
  await d.press("Guardar", -1)
  await inSidebar("Marketing Digital")
  await until("the new name on its project", async () => (await projectOf("marketing")).name === "Marketing Digital")
  check(true, "renaming the bot renames what the header shows")
  console.log("over the bots' pages, as the image shows")
  {
    await choose("General")
    type Screen = Awaited<ReturnType<typeof d.screen>>
    const on = (screen: Screen, [x, y]: readonly [number, number]) => screen(x, y)[1]
    /** The highlight of the chosen bot's row: OpenCode's Home has nothing there. */
    const bot = (await d.see(/^Sesiones de General(,|$)/)).rect
    const ours = [bot[0] + bot[2] - 30, bot[1] + bot[3] / 2] as const
    /** A point of the page with nothing drawn. */
    const blank = [1100, 700] as const
    // With the pointer away, so that no row is under it.
    await d.input({ type: "move", x: blank[0], y: blank[1] })
    const page = await d.screen("uso-34-page")

    const chat = await until("its session on Home", async () => (await d.elements()).find((e) => e.rect[0] > 500 && e.text === "Portada"))
    await d.click(700, chat.rect[1] + chat.rect[3] / 2, "secondary")
    const danger = (await d.see("Eliminar…")).rect
    let screen = await d.screen("uso-35-menu")
    const red = Array.from({ length: Math.floor(danger[2]) }, (_, x) =>
      Array.from({ length: Math.floor(danger[3]) }, (_, y) => screen(danger[0] + x, danger[1] + y)),
    ).flat()
    check(red.some(([r, g]) => r > g + 60) && on(screen, ours) === on(page, ours), "a row's menu is seen over the bots' page")
    // A press on another row only closes the menu, with either button, as with OpenCode's.
    const other = await until("another row on Home", async () => (await d.elements()).find((e) => e.rect[0] > 500 && e.text === "Cuatro"))
    for (const button of [undefined, "secondary"] as const) {
      if (button) await d.click(700, chat.rect[1] + chat.rect[3] / 2, button)
      await d.click(900, other.rect[1] + other.rect[3] / 2, button)
      await Bun.sleep(600)
      check(
        !(await d.find("Eliminar…")) && (await d.find(/^Sesiones de General(,|$)/)),
        `a ${button ?? "primary"} press on another row closes the menu, and nothing else`,
      )
    }

    // Opened near the sidebar's end, so that the menu reaches over the page.
    const general = await inSidebar("General")
    await d.click(general.rect[0] + general.rect[2] - 60, general.rect[1] + general.rect[3] / 2, "secondary")
    const entry = (await d.see("Ajustes del bot")).rect
    const beyond = [entry[0] + entry[2] - 8, entry[1] + entry[3] / 2] as const
    screen = await d.screen("uso-36-bot-menu")
    check(beyond[0] > 260 && on(screen, beyond) !== on(page, beyond), "a bot's menu in the sidebar is whole, over the page")
    await d.input({ type: "key", name: "Escape" })
    await d.gone("Ajustes del bot")

    for (const [from, name] of [["Inicio", "uso-37-search-home"], ["Kanban", "uso-38-search-kanban"]] as const) {
      await side(from)
      const before = await d.screen(`${name}-before`)
      await d.input({ type: "key", name: "f", ctrl: true, shift: true })
      await d.see("Mostrar sesiones archivadas")
      screen = await d.screen(name)
      const { rect } = (await d.elements()).find((e) => e.role === "dialog")!
      const inside = [rect[0] + rect[2] - 40, rect[1] + 20] as const
      check(on(screen, blank) < on(before, blank) && on(screen, inside) > on(screen, blank) + 8, `OpenCode's search from ${from} is over the page, which is dimmed`)
      await d.input({ type: "key", name: "Escape" })
      await d.gone("Mostrar sesiones archivadas")
    }

    await side("Inicio")
    const rest = await d.screen("uso-39-page")
    await side("Buscar sesiones")
    await until("the bots' search", async () => (await d.elements()).some((e) => e.role === "dialog"))
    screen = await d.screen("uso-40-own-dialog")
    // Dimmed as the sidebar, and still ours: the chosen bot's row stands out from the blank page.
    check(on(screen, blank) < on(rest, blank) && on(screen, ours) !== on(screen, blank), "a window of the plugin leaves its page, dimmed")
    await d.input({ type: "key", name: "Escape" })
    await until("the search gone", async () => !(await d.elements()).some((e) => e.role === "dialog"))
  }

  console.log("search")
  const old = await api("post", "/api/session", { location: { directory: "/h/.config/opencode-bots/bots/general" }, title: "Guardada" })
  await ask(old.id, "SESION_GUARDADA")
  await api("patch", `/api/session/${old.id}`, { archived: true })
  /** A row of the search's dialog, which is right of the sidebar. */
  const result = (text: string | RegExp) =>
    until(`${text} in the search`, async () =>
      (await d.elements()).find((e) => e.role === "listitem" && (typeof text === "string" ? e.text === text : text.test(e.text))),
    )
  const results = async () => (await d.elements()).filter((e) => e.role === "listitem").map((e) => e.text)
  const open = async (text: string) => {
    const row = await result(text)
    await d.click(row.rect[0] + 100, row.rect[1] + row.rect[3] / 2)
  }
  await side("Buscar sesiones")
  await result("Tres · Marketing Digital")
  check(!(await results()).some((text) => /Sesion normal|Guardada/.test(text)), "the search lists the bots' recent sessions, none of Normal nor archived")
  await d.shot("uso-28-search")
  await d.type("Sesion normal")
  await d.see("No se encontraron resultados")
  check(true, "and finds nothing of Normal")
  for (let i = 0; i < 13; i++) await d.input({ type: "key", name: "Backspace" })
  await d.type("marketing")
  await result("Uno · Marketing Digital")
  check((await results()).every((text) => text.includes("Marketing")), "a bot's name lists its sessions")
  await d.input({ type: "key", name: "Escape" })
  await d.gone("Tres · Marketing Digital")
  check(true, "Escape closes it")

  await api("post", "/api/session", { location: { directory: "/h/.config/opencode-bots/bots/general" }, title: "Búsqueda" })
  await api("post", "/api/session", { location: { directory: "/h/.config/opencode-bots/bots/general" }, title: "Revision" })
  for (const [typed, row] of [["busqueda", "Búsqueda · General"], ["revisión", "Revision · General"]] as const) {
    await side("Buscar sesiones")
    await d.type(typed)
    await result(row)
    await d.input({ type: "key", name: "Escape" })
    await d.gone(row)
  }
  check(true, "accents do not matter, typed or in the title")

  for (let i = 1; i <= 20; i++)
    await api("post", "/api/session", { location: { directory: "/h/.config/opencode-bots/bots/general" }, title: `Nota ${i}` })
  await side("Buscar sesiones")
  await d.type("Nota")
  const first = await result("Nota 20 · General")
  // Up from the first goes round to the last, which is further down than the dialog is tall.
  await d.input({ type: "key", name: "ArrowUp" })
  await until("the list scrolled to its end", async () => (await result("Nota 1 · General")).rect[1] <= first.rect[1] + 500)
  await d.shot("uso-30-search-scrolled")
  await d.input({ type: "key", name: "ArrowDown" })
  // Within a few points: the first place was read while the dialog was still growing into view.
  await until("and back to its start", async () => Math.abs((await result("Nota 20 · General")).rect[1] - first.rect[1]) < 12)
  check(true, "the arrows go round a long list, which follows them")
  // With the pointer resting on a row, the list scrolls under it: the highlight stays with the keys.
  await d.input({ type: "move", x: first.rect[0] + 200, y: first.rect[1] + 200 })
  await d.input({ type: "move", x: first.rect[0] + 201, y: first.rect[1] })
  for (let i = 0; i < 17; i++) await d.input({ type: "key", name: "ArrowDown" })
  await d.shot("uso-31-search-pointer")
  await d.input({ type: "key", name: "Enter" })
  await until("the eighteenth open", async () =>
    (await d.elements()).some((e) => e.rect[0] > 240 && e.rect[1] < 60 && e.text === "Nota 3"),
  )
  check(true, "arrow down and Enter open the one highlighted, with the pointer resting on the list")
  await side("Buscar sesiones")
  await d.type("Nota")
  await result("Nota 20 · General")
  await d.input({ type: "key", name: "Escape" })
  await d.gone("Nota 20 · General")

  await side("Buscar sesiones")
  // What is typed before the dialog has the keyboard is lost.
  await result("Nota 20 · General")
  await d.type("Guard")
  await result("Guardada · General")
  await d.see("Archivadas")
  await d.shot("uso-29-search-archived")
  await open("Guardada · General")
  await d.see("SESION_GUARDADA")
  check(true, "an archived session is found, in its group, and opened")
  await side("Buscar sesiones")
  await d.type("o")
  await result("Uno · Marketing Digital")
  const found = await results()
  // The arrows move the highlight and Enter opens it.
  await d.input({ type: "key", name: "ArrowDown" })
  await d.input({ type: "key", name: "ArrowUp" })
  await d.input({ type: "key", name: "Backspace" })
  await d.type("Dos")
  await result("Dos · Marketing Digital")
  await d.input({ type: "key", name: "Enter" })
  await d.see("SESION_DOS")
  check(found.length > 1, "Enter opens the highlighted one")

  // General, unfolded, would push the other bot off the sidebar.
  for (const note of (await sessions("general")).filter((s) => s.title.startsWith("Nota ")))
    await api("patch", `/api/session/${note.id}`, { archived: true })

  // Normal keeps OpenCode's search, and opening a bot's session from it goes to Bots.
  await switchTo("Normal")
  await d.input({ type: "key", name: "f", ctrl: true, shift: true })
  await d.type("Sesion normal")
  await d.press("Sesion normal", -1)
  await d.see("NORMAL_UNO")
  check(!(await d.find("Kanban")), "Normal's search is OpenCode's")
  check(!(await d.elements()).some((e) => e.rect[0] < 240 && e.text === "Charla"), "bot chats are not listed there")
  await switchTo("Bots")
  await d.gone("NORMAL_UNO")
  check(true, "and the normal chat is not left in front in Bots")
  await switchTo("Normal")
  // The sidebar is still being redrawn right after the change.
  await d.gone("Kanban")
  await d.input({ type: "key", name: "f", ctrl: true, shift: true })
  await d.type("Uno")
  await d.press("Uno", -1)
  await d.see("Kanban")
  check(true, "opening a bot's session from it goes to Bots")

  // A bot's project is now the last used, which OpenCode's "New session" would take.
  await side("Charla")
  await d.see("HOLA_MARKETING")
  await switchTo("Normal")
  // OpenCode's Home has a project chosen, which "New session" would take: its row lets go of it.
  const chosen = (await d.see(/^Buscar sesiones en /)).text.replace("Buscar sesiones en ", "")
  await d.press(chosen)
  await d.gone(/^Buscar sesiones en /)
  await side("Nueva sesión")
  await staysNormal("New session from Home, with no project chosen")
  await switchTo("Bots")
  await side("Charla")
  await d.see("HOLA_MARKETING")
  await switchTo("Normal")
  await d.input({ type: "key", name: "t", ctrl: true })
  await staysNormal("and by its keys")
  // From a chat of Normal with something half typed in it: the new draft is still empty.
  async function halfType(message: string) {
    const prompt = await d.see("Prompt")
    await d.click(prompt.rect[0] + 40, prompt.rect[1] + 24)
    await d.type(message)
  }
  await side("Sesion normal")
  await d.see("NORMAL_UNO")
  await halfType("A_MEDIAS_NORMAL")
  await d.input({ type: "key", name: "t", ctrl: true })
  await staysNormal("and from a chat with something half typed")
  await switchTo("Bots")
  await side("Charla")
  await d.see("HOLA_MARKETING")
  await side("Nueva sesión")
  await d.see("/h/.config/opencode-bots/bots/general")
  await halfType("A_MEDIAS_BOT")
  await switchTo("Normal")
  // From an empty composer: were it still the one asked when the draft opens, the draft would be moved.
  await side("Sesion normal")
  await d.see("NORMAL_UNO")
  await halfType("")
  await d.input({ type: "key", name: "a", ctrl: true })
  await d.input({ type: "key", name: "Backspace" })
  await d.gone(/A_MEDIAS_NORMAL/)
  await side("A_MEDIAS_BOT")
  await d.see("/h/.config/opencode-bots/bots/general")
  await Bun.sleep(800)
  check((await d.find("Kanban")) && (await d.find(/A_MEDIAS_BOT/)) && (await d.find("/h/.config/opencode-bots/bots/general")), "a bot's draft with text opens from Normal, in Bots, with its text")
  await switchTo("Bots")

  console.log("a new session of a bot starts on its model")
  const composerOn = (model: string) => element(`Elegir modelo: Falso / ${model}`, "button")
  /** Picks an effort on the composer's own panel, which OpenCode remembers for that model. */
  async function effort(now: string, next: string) {
    await tap(`Elegir modelo: Falso / ${now}`, "button")
    await element("Buscar modelos", "textbox")
    await tap(next, "button")
    await d.click(450, 250)
    await d.gone("Buscar modelos")
  }
  // The user's last effort for that model is another one.
  await side("Portada")
  await d.see("HOLA_GENERAL")
  await tap(/^Elegir modelo: /, "button")
  await element("Buscar modelos", "textbox")
  await tap(/^otro/, "option")
  await tap("Low", "button")
  await d.click(450, 250)
  await d.gone("Buscar modelos")
  await composerOn("otro Low")
  await side("Marketing Digital", "secondary")
  await d.press("Nueva sesión", -1)
  await d.see("/h/.config/opencode-bots/bots/marketing")
  await composerOn("otro High")
  await d.shot("uso-48-draft-model")
  const opening = await say("PRIMER_ENVIO")
  check(opening.model === "otro" && opening.reasoning_effort === "high", "its first message goes with the bot's model and effort, not the last used")

  // What the user then changes in a draft stays.
  await side("Marketing Digital", "secondary")
  await d.press("Nueva sesión", -1)
  await composerOn("otro High")
  await effort("otro High", "Low")
  await composerOn("otro Low")
  await rpc("update", { id: "marketing", description: "OTRA_DESCRIPCION" })
  await rpc("update", { id: "marketing", model: { providerID: "falso", id: "otro", variant: "medium" } })
  await Bun.sleep(1500)
  await composerOn("otro Low")
  check((await say("SEGUNDO_ENVIO")).reasoning_effort === "low", "and a change made in the draft is respected")

  // Normal is left as it was.
  await switchTo("Normal")
  await d.input({ type: "key", name: "t", ctrl: true })
  await element(/^Elegir modelo: Falso \/ base/, "button")
  check(true, "a draft of Normal keeps the user's model")
  await switchTo("Bots")
  await side("Charla")
  await d.see("HOLA_MARKETING")

  console.log("tomorrow")
  // A draft left with an effort that is not the bot's.
  await side("Marketing Digital", "secondary")
  await d.press("Nueva sesión", -1)
  await composerOn("otro Medium")
  await effort("otro Medium", "Low")
  await halfType("BORRADOR_DE_AYER")
  await side("Charla")
  // Its chat in front: the header, not the sidebar, names the bot.
  const header = async () => (await d.elements()).some((e) => e.rect[0] > 240 && e.rect[1] < 60 && e.text === "Marketing Digital")
  await until("the bot's chat open", header)
  // Folded, to find it so tomorrow.
  await side("General")
  await inSidebar(/^General, .*Expandir$/)
  // OpenCode writes what is open some seconds later, and closing is a kill here: a copy of its store
  // (locked while it runs) says when it has.
  const chat = talk
  await until("the open chat and the fold on disk", async () => {
    await shell("cp /h/.local/share/rune-opencode.stable/opencode.sqlite* /tmp/")
    const store = new Database("/tmp/opencode.sqlite")
    const saved = store.query("SELECT value FROM state WHERE key = 'lastActiveUrl'").get() as { value: string } | null
    const folded = store.query("SELECT value FROM state WHERE key = 'folded'").get() as { value: string } | null
    store.close()
    return saved?.value.includes(chat) && folded?.value.includes("general")
  })
  await app.close()
  await shell("opencode service restart")
  app = await startDesktop()
  d = app.desktop
  await d.see("Kanban")
  check(true, "Bots mode is remembered")
  // OpenCode lists its drafts in Normal; in Bots they are out of sight.
  await switchTo("Normal")
  await side("BORRADOR_DE_AYER")
  await d.see("Kanban")
  // Long enough for the bot's model to be put over it, were it.
  await Bun.sleep(1500)
  check(await composerOn("otro Low"), "a draft from before keeps what was picked in it")
  await side("Charla")
  await d.see("HOLA_MARKETING")
  await inSidebar(/^General, .*Expandir$/)
  check(true, "and a bot left folded stays so")
  await side("General")
  console.log("a new session, beside OpenCode's own")
  await side("Nueva sesión")
  await d.see("/h/.config/opencode-bots/bots/general")
  await d.shot("uso-07-new-session")
  check(true, "a bot's new session names the bot and its working folder")
  // A blank point of the row, right of where OpenCode's search opens: just past the folder, at the row's end.
  const folder = (await d.see("/h/.config/opencode-bots/bots/general")).rect
  const blank = [folder[0] + folder[2] + 6, folder[1] + folder[3] / 2] as const
  const bright = (await d.screen("uso-32-draft"))(...blank)[1]
  await d.input({ type: "key", name: "f", ctrl: true, shift: true })
  await d.see("Mostrar sesiones archivadas")
  check((await d.screen("uso-33-draft-search"))(...blank)[1] < bright * 0.8, "OpenCode's search dims the row of the draft too")
  await d.input({ type: "key", name: "Escape" })
  await d.gone("Mostrar sesiones archivadas")
  // The row on top is still the plugin's: it offers the bots, not the projects.
  await d.press("General", -1)
  // Right of the sidebar, which names them too.
  await until("the bots offered", async () => (await d.elements()).some((e) => e.rect[0] > 300 && e.text === "Finanzas"))
  await d.input({ type: "key", name: "Escape" })
  check(true, "and the bot is chosen there")
  await switchTo("Normal")
  await d.input({ type: "key", name: "t", ctrl: true })
  await staysNormal("and after a restart, before passing by any normal folder")
  await side("Nueva sesión")
  await d.shot("uso-07-new-session-normal")
  // OpenCode's own header and pinned rows, to look at beside the bots'.
  await side("Sesion normal", "secondary")
  await d.press("Fijar", -1)
  await side("Sesion normal")
  await d.see("NORMAL_UNO")
  await d.shot("uso-10-pinned-normal")
  // OpenCode's own screen, to compare with the bots'.
  await side("Automatizaciones")
  await d.shot("uso-16-automations-normal")
  await side("Sesion normal")
  await d.see("NORMAL_UNO")
  /** Where the three rows both modes have start, the first of each: OpenCode's own stay below, off screen. */
  const menu = async (mode: "Normal" | "Bots") => {
    await switchTo(mode)
    await Bun.sleep(600)
    const rows = (await d.elements()).filter((e) => e.role === "button" && e.rect[0] < 240)
    return ["Nueva sesión", "Inicio", "Buscar sesiones"].map((text) => rows.find((e) => e.text === text)!.rect[1]).join()
  }
  const sameHeight = async () => (await menu("Normal")) === (await menu("Bots"))
  check(await sameHeight(), "the menu starts at the same height in both modes")
  // The sidebar at its narrowest.
  await d.input({ type: "drag", x: 244, y: 500, dx: -200, dy: 0, dur: 0.5 })
  check(await sameHeight(), "and with a narrow sidebar")

  const scheduling = talk
  await api("post", "/api/experimental/automation", {
    sessionID: scheduling,
    name: "De Marketing",
    trigger: { type: "cron", cron: "0 9 * * *" },
    action: { type: "prompt", prompt: "NUNCA", to: { session: scheduling } },
  })
  await side("Inicio")
  {
    // By its place: OpenCode's own Home, under the page, has rows with buttons of the same names.
    const row = (await d.see(/^Sesiones de General(,|$)/)).rect
    const mid = row[1] + row[3] / 2
    const more = () => d.click(row[0] + row[2] - 38, mid)
    /** A point of the row with nothing drawn, to tell whether it is lit. */
    const bare = async (name: string) => (await d.screen(name))(row[0] + row[2] - 80, mid).join()
    const point = async (x: number, y: number) => (await d.input({ type: "move", x, y }), await Bun.sleep(400))
    const searched = async () => (await d.elements()).filter((e) => /^Buscar sesiones/.test(e.text)).map((e) => e.text).join()
    const before = await searched()
    await point(900, 700)
    const unlit = await bare("uso-03a-row")
    await point(row[0] + 40, mid)
    await d.shot("uso-03b-row-buttons")
    await more()
    await d.see("Ajustes del bot")
    await point(900, 700)
    check((await bare("uso-03c-row-menu")) !== unlit, "the three dots of a bot's row open its menu, and the row stays lit")
    await d.input({ type: "key", name: "Escape" })
    await d.gone("Ajustes del bot")
    await until("the row unlit once the menu is closed", async () => (await bare("uso-03d-row-closed")) === unlit)
    check((await searched()) === before, "and pressing them does not choose the bot")
    await point(row[0] + 40, mid)
    await more()
    await d.press("Ajustes del bot")
    await d.see("Volver a bots")
    check(true, "and what is picked there is done")
  }
  await side("Inicio")
  await choose("Finanzas")
  await d.press("Archivadas")
  await lists("No hay sesiones archivadas")
  // Pressed, not only looked for: OpenCode's own Home, under the page, has one too.
  const offered = (await d.elements()).findLast((e) => e.rect[0] > 500 && e.rect[1] < 160 && e.text === "Nueva sesión")!.rect
  await d.click(offered[0] + offered[2] / 2, offered[1] + offered[3] / 2)
  await d.see("/h/.config/opencode-bots/bots/finanzas")
  check(true, "an empty archive still offers a new session")
  await side("Inicio")
  await d.press(/^Sesiones de Finanzas(,|$)/)
  // Every bot's archive stays open while one of the bots is deleted.
  await d.press("Archivadas")
  await lists("Guardada")
  await side("Marketing Digital", "secondary")
  await d.press("Eliminar…")
  await d.press("Eliminar")
  await until("the bot put aside", () => existsSync("/h/.config/opencode-bots/trash/marketing/bot.json"))
  check(true, "a bot is deleted from its menu")
  check(!(await api<any[]>("get", "/api/experimental/automation")).length, "and its automations with it")
  // Long enough for the list to be read again, and for a complaint to show.
  await Bun.sleep(1500)
  await lists("Guardada")
  check(!(await d.find("Este bot ya no existe.")), "and every bot's archive, open meanwhile, goes on without complaining")
}
