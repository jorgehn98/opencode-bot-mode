import { expect, test } from "bun:test"

// By a path the type checker does not follow: it is written against the window's global types.
const module_ = "../../gui/bot-settings/text"
const { createText } = await import(module_)

;(globalThis as any).task = { spawn: (run: () => unknown) => run() }

test("what an editor still says from before the plugin was reloaded is nobody's, and is not saved", async () => {
  const editor = { Text: () => "from before", SetText: () => {}, FocusChanged: { Connect: () => {} }, Submitted: { Connect: () => {} } }
  const saved: string[] = []
  const text = createText({ CreateEditor: () => editor } as any, async (of: string) => !!saved.push(of))
  await text.commit()
  expect(saved).toEqual([])
})

test("an old reading that arrives while a text is being saved does not replace it", async () => {
  let value = ""
  const editor = {
    Text: () => value,
    SetText: (text: string) => (value = text),
    FocusChanged: { Connect: () => {} },
    Submitted: { Connect: () => {} },
  }
  let answer: (saved: boolean) => void
  const text = createText({ CreateEditor: () => editor } as any, () => new Promise<boolean>((done) => (answer = done)))
  text.fill("sales", "before")
  editor.SetText("typed")
  const saving = text.commit()
  text.fill("sales", "before")
  expect(value).toBe("typed")
  answer!(true)
  await saving
})
