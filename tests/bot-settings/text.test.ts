import { expect, test } from "bun:test"

// By a path the type checker does not follow: it is written against the window's global types.
const module_ = "../../gui/bot-settings/text"
const { createText } = await import(module_)

;(globalThis as any).task = { spawn: (run: () => unknown) => run() }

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
