import { expect, mock, test } from "bun:test"

// By a path the type checker does not follow: it is written against the window's global types.
// Only the app has it; the client draws nothing.
mock.module("@opencode/ui", () => ({ default: {} }))
const module_ = "../../gui/bots/client"
const { createBots } = await import(module_)

;(globalThis as any).task = { spawn: (run: () => unknown) => run(), wait: async () => {} }

test("an icon is held small, and asked for again when OpenCode dropped it", async () => {
  const signal = () => ({ Connect: () => {}, Fire: () => {}, Version: () => 0 })
  const loaded: Array<[string, unknown]> = []
  const states: string[] = []
  let wrong = false
  const service = {
    RpcAsync: async () => ({ ok: true, json: { output: { root: "/bots", home: "/h", bots: [], groups: [], common: {} } } }),
    RequestAsync: async () => ({
      ok: true,
      json: [
        { id: "1", canonical: "/bots/bots/sales", icon: { override: "data:sales" } },
        { id: "2", canonical: "/another", icon: { override: "data:another" } },
      ],
    }),
    Load: (source: string, options: unknown) => {
      if (wrong) return states.length - 1
      states.push("loading")
      return loaded.push([source, options]) - 1
    },
    State: (image: number) => ({ status: states[image] }),
    OnEvent: signal,
    Connected: signal(),
  }
  const bots = createBots({ CreateSignal: signal, GetService: () => service } as any)
  await Bun.sleep(10)
  expect(loaded).toEqual([["data:sales", { maxSize: 96 }]])
  const loading = bots.changed.Version()
  states[0] = "loaded"
  expect(bots.changed.Version()).not.toBe(loading)
  states[0] = "failed"
  bots.changed.Version()
  expect(bots.project("/bots/bots/sales").image).toBe(1)
  // One that cannot be drawn is the same one again: the letter takes its place.
  wrong = true
  states[1] = "failed"
  bots.changed.Version()
  expect(bots.project("/bots/bots/sales").image).toBeUndefined()
})

test("a save waits for the one before it on the same bot, and not for another bot's", async () => {
  const sent: string[] = []
  let first: () => void
  const signal = () => ({ Connect: () => {}, Fire: () => {}, Version: () => 0 })
  const bots = createBots({
    CreateSignal: signal,
    GetService: () => ({
      RpcAsync: async (_: string, method: string, input: any) => {
        if (method !== "update") return { ok: false }
        if (input.name === "first") await new Promise<void>((done) => (first = done))
        sent.push(input.name)
        return { ok: true, json: { output: {} } }
      },
      OnEvent: () => signal(),
      Connected: signal(),
    }),
  } as any)

  const all = [
    bots.call("update", { id: "sales", name: "first" }),
    bots.call("update", { id: "sales", name: "second" }),
    bots.call("update", { id: "support", name: "other" }),
  ]
  await Bun.sleep(10)
  expect(sent).toEqual(["other"])
  first!()
  await Promise.all(all)
  expect(sent).toEqual(["other", "first", "second"])
})
