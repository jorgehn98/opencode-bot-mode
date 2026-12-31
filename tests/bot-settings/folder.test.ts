import { expect, test } from "bun:test"
import { shortPath } from "../../gui/bot-settings/folder"

test("the user's folder is ~, and a long path is cut at its start", () => {
  expect(shortPath("/home/ana/.config/opencode-bots/bots/sales", "/home/ana")).toBe("~/.config/opencode-bots/bots/sales")
  expect(shortPath("/home/anabel/work", "/home/ana")).toBe("/home/anabel/work")
  const long = shortPath(`/srv/${"deep/".repeat(12)}site`, "/home/ana")
  expect(long).toStartWith("…")
  expect(long).toEndWith("/deep/site")
  expect(long).toHaveLength(44)
})
