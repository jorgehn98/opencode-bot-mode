import { expect, test } from "bun:test"

// By a path the type checker does not follow: it is written against the window's global types.
const module_ = "../../gui/library/store"
const { createLibrary } = await import(module_)

;(globalThis as any).task = { spawn: (run: () => unknown) => run() }

test("asked for before the bots are listed, it is read once they are", async () => {
  let root = ""
  let listed: () => void
  const tools = { common: {}, groups: {}, bots: {}, skills: [], connectors: [], plugins: [], without: {}, folder: {} }
  const library = createLibrary(
    { CreateSignal: () => ({ Fire: () => {} }), GetService: () => ({ EncodeUri: encodeURIComponent, OnEvent: () => ({ Connect: () => {} }) }) } as any,
    {
      root: () => root,
      changed: { Connect: (then: () => void) => (listed = then) },
      call: async () => ({ ok: true, value: tools }),
      request: async () => ({ ok: true, json: { data: [] } }),
    } as any,
  )
  await library.load()
  root = "/bots"
  listed!()
  await Bun.sleep(10)
  expect(library.data()).toEqual(tools)
})
