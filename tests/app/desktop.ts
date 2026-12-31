// The sandboxed OpenCode: service, virtual compositor, Desktop, and a driver over `--inspect-socket`.
import { connect, type Socket } from "node:net"
import { inflateSync } from "node:zlib"
import { existsSync, readFileSync, rmSync } from "node:fs"

export async function shell(command: string) {
  const child = Bun.spawn(["bash", "-c", command], { stdout: "pipe", stderr: "pipe" })
  const [stdout, stderr] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text()])
  if ((await child.exited) !== 0) throw new Error(`${command}\n${stderr}${stdout}`)
  return stdout
}

/** `opencode api`, unwrapping the `{ data }` envelope some routes use. */
export async function api<T = any>(method: string, path: string, body?: unknown): Promise<T> {
  const data = body === undefined ? "" : ` --data '${JSON.stringify(body).replaceAll("'", `'\\''`)}'`
  const text = await shell(`opencode api ${method} '${path}'${data}`)
  const json = text.trim() ? JSON.parse(text) : undefined
  return (json?.data ?? json) as T
}

/** A method of the plugin, once its server part has loaded. */
export async function rpc<T = any>(method: string, input: object = {}) {
  const answer = await until(`the plugin to answer ${method}`, () =>
    api("post", `/api/rpc/bot-mode/${method}`, { input }).catch((error) => {
      if (!String(error).includes("rpc.unavailable")) throw error
    }),
  )
  return (answer as { output: T }).output
}

export async function until<T>(what: string, probe: () => T | Promise<T>, timeout = 20000): Promise<NonNullable<T>> {
  const end = Date.now() + timeout
  for (;;) {
    const value = await probe()
    if (value) return value as NonNullable<T>
    if (Date.now() > end) throw new Error(`Timed out waiting for ${what}`)
    await Bun.sleep(250)
  }
}

export interface Element {
  text: string
  role?: string
  rect: [number, number, number, number]
}

const KEY =
  /^(action|automations|bot|chat|command|common|compaction|day|dialog|effect|error|extensions|group|home|inbox|kanban|library|mode|model|permissions|project|restart|rune|session|settings|sidebar|tabs|tools|ui)(\.[A-Za-z0-9_]+)+$/

/** `run.ts --dark` paints the whole run dark; screenshots carry the scheme in their name. */
export const SCHEME = process.env.BOT_MODE_SCHEME === "dark" ? "dark" : "light"

/** JSON-RPC client of one Desktop window. */
export class Desktop {
  private buffer = ""
  private next = 0
  private waiting = new Map<number, (message: any) => void>()

  private constructor(private socket: Socket) {
    socket.on("data", (data) => {
      this.buffer += data
      for (let end = this.buffer.indexOf("\n"); end >= 0; end = this.buffer.indexOf("\n")) {
        const line = this.buffer.slice(0, end)
        this.buffer = this.buffer.slice(end + 1)
        if (!line.trim()) continue
        const message = JSON.parse(line)
        this.waiting.get(message.id)?.(message)
      }
    })
  }

  static connect(path: string) {
    return new Promise<Desktop>((resolve, reject) => {
      const socket = connect(path, () => resolve(new Desktop(socket)))
      socket.once("error", reject)
    })
  }

  call<T = any>(method: string, params: object = {}): Promise<T> {
    const id = ++this.next
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`No answer to ${method}`)), 10000)
      this.waiting.set(id, (message) => {
        clearTimeout(timer)
        this.waiting.delete(id)
        if (message.error) reject(new Error(`${method}: ${message.error.message}`))
        else resolve(message.result as T)
      })
      this.socket.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n")
    })
  }

  async elements(): Promise<Element[]> {
    const { tree } = await this.call("tree")
    return tree.elements
      .filter((element: any) => element.label || element.text)
      .map((element: any) => ({
        text: String(element.label || element.text).replace(/[\u2068\u2069]/g, ""),
        role: element.role,
        rect: element.rect,
      }))
  }

  async find(text: string | RegExp, nth = 0) {
    const matches = (await this.elements()).filter((e) => (typeof text === "string" ? e.text === text : text.test(e.text)))
    return matches.at(nth)
  }

  see(text: string | RegExp) {
    return until(`${text} on screen`, () => this.find(text))
  }

  async gone(text: string | RegExp) {
    await until(`${text} to leave the screen`, async () => !(await this.find(text)))
  }

  async press(text: string | RegExp, nth = 0, button?: "secondary") {
    const element = await until(`${text} to press`, () => this.find(text, nth))
    const [x, y, width, height] = element.rect
    await this.click(x + width / 2, y + height / 2, button)
  }

  async click(x: number, y: number, button?: "secondary") {
    await this.call("input", { event: { type: "click", x, y, ...(button ? { button } : {}) } })
    // The screen has no "done" to wait for: long enough for the click to show.
    await Bun.sleep(200)
  }

  async input(event: object) {
    await this.call("input", { event })
    await Bun.sleep(100)
  }

  async shot(name: string) {
    await Bun.sleep(400)
    // A text shown by its key has no translation, here or in OpenCode.
    const raw = (await this.elements()).find((e) => KEY.test(e.text) && !/\.(json|md|ts|txt)$/.test(e.text))
    if (raw) throw new Error(`Untranslated key on screen ${name}: ${raw.text}`)
    const path = `/out/${name}-${SCHEME}.png`
    rmSync(path, { force: true }) // snap never overwrites
    await this.call("snap", { path })
  }

  /** What is on screen: the elements tell what is there, only the image what is seen. */
  async screen(name: string) {
    await this.shot(name)
    return pixels(readFileSync(`/out/${name}-${SCHEME}.png`))
  }

  async type(text: string) {
    await this.input({ type: "type", text })
  }

  /**
   * Waits until an element is seen. On a first launch OpenCode's splash covers the window, and takes its
   * presses, while the tree already lists what is under it.
   */
  async painted(label: string) {
    const [x, y, width, height] = (await this.see(label)).rect
    const path = "/out/painted.png"
    await until(`${label} to be painted`, async () => {
      rmSync(path, { force: true })
      await this.call("snap", { path })
      const at = pixels(readFileSync(path))
      const under = at(x, y).join()
      for (let dx = 0; dx < width; dx++)
        for (let dy = 0; dy < height; dy++) if (at(x + dx, y + dy).join() !== under) return true
    })
  }

  /** Approves the installed plugin and switches to the sidebar layout, which bot mode needs. */
  async firstRun() {
    await this.press("Habilitar", -1)
    await this.painted("Menú de OpenCode")
    await this.press("Menú de OpenCode")
    await this.press("OpenCode", -1)
    await this.press("Archivo", -1)
    await this.press("Ajustes", -1)
    await this.press("Barra lateral", -1)
    await this.press("Volver a la aplicación", -1)
  }
}

/** The colour at each point of an 8-bit PNG, which is all a snapshot is. */
function pixels(png: Buffer) {
  const width = png.readUInt32BE(16)
  const channels = png[25] === 6 ? 4 : 3
  const data: Buffer[] = []
  for (let at = 8; at < png.length; at += png.readUInt32BE(at) + 12)
    if (png.toString("latin1", at + 4, at + 8) === "IDAT") data.push(png.subarray(at + 8, at + 8 + png.readUInt32BE(at)))
  const raw = inflateSync(Buffer.concat(data))
  const line = width * channels
  const out = Buffer.alloc((raw.length / (line + 1)) * line)
  // Each line starts with its filter: what each byte is a difference from.
  for (let y = 0; y * line < out.length; y++) {
    const filter = raw[y * (line + 1)]!
    for (let x = 0; x < line; x++) {
      const i = y * line + x
      const left = x < channels ? 0 : out[i - channels]!
      const up = y ? out[i - line]! : 0
      const corner = y && x >= channels ? out[i - line - channels]! : 0
      const guess = left + up - corner
      const [a, b, c] = [Math.abs(guess - left), Math.abs(guess - up), Math.abs(guess - corner)]
      const paeth = a <= b && a <= c ? left : b <= c ? up : corner
      out[i] = raw[y * (line + 1) + 1 + x]! + [0, left, up, (left + up) >> 1, paeth][filter]!
    }
  }
  return (x: number, y: number) => [...out.subarray(Math.round(y) * line + Math.round(x) * channels).subarray(0, 3)] as [number, number, number]
}

/** Starts Desktop on a virtual compositor. One instance per HOME: further windows share it. */
/** The window last started, to show what was on screen when a scenario fails. */
export let current: Desktop | undefined

export async function startDesktop() {
  await shell(
    "[ -S $XDG_RUNTIME_DIR/wayland-9 ] || { setsid kwin_wayland --virtual --width 1300 --height 1300 --no-lockscreen --no-global-shortcuts --socket wayland-9 >>/out/kwin.log 2>&1 & }",
  )
  await until("the compositor", () => existsSync(`${process.env.XDG_RUNTIME_DIR}/wayland-9`))
  const socket = `/out/inspect.sock`
  await shell(`rm -f ${socket}`)
  const child = Bun.spawn(
    ["/app/usr/bin/opencode", "--inspect-socket", socket, "--scheme", SCHEME],
    {
      cwd: "/out",
      env: { ...process.env, WAYLAND_DISPLAY: "wayland-9", LD_LIBRARY_PATH: "/app/usr/lib" },
      stdout: Bun.file(`/out/app-${Date.now()}.log`),
      stderr: Bun.file(`/out/app-${Date.now()}.err.log`),
    },
  )
  await until("the inspect socket", () => existsSync(socket))
  const desktop = await Desktop.connect(socket)
  await desktop.call("window.resize", { width: 1300, height: 850 })
  current = desktop
  return {
    desktop,
    async close() {
      child.kill()
      await child.exited
    },
  }
}
