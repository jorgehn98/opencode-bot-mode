import { expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import en from "../gui/locales/en.json"

const holes = (text: string) => (text.match(/{{\w+}}/g) ?? []).sort()

test("every language says the same things", () => {
  const folder = join(import.meta.dirname, "../gui/locales")
  for (const file of new Bun.Glob("*.json").scanSync(folder)) {
    const other: Record<string, string> = JSON.parse(readFileSync(join(folder, file), "utf8"))
    expect([file, Object.keys(other).sort()]).toEqual([file, Object.keys(en).sort()])
    for (const [key, text] of Object.entries(en)) expect([file, key, holes(other[key]!)]).toEqual([file, key, holes(text)])
  }
})
