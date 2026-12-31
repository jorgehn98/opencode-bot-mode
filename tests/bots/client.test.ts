import { expect, mock, test } from "bun:test"

// By a path the type checker does not follow: it is written against the window's global types.
// Only the app has it; the client draws nothing.
mock.module("@opencode/ui", () => ({ default: {} }))
const module_ = "../../gui/bots/client"
const { createBots } = await import(module_)

;(globalThis as any).task = { spawn: (run: () => unknown) => run(), wait: async () => {} }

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
