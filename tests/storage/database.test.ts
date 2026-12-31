import { join } from "node:path"
import { expect, test } from "bun:test"
import { knownBots, noteBot, openDatabase } from "../../server/storage/database"
import { temporaryFolder } from "../temporary"

const folder = temporaryFolder()
const path = () => join(folder(), "data", "bots.db")

test("remembers every bot there has been, across restarts and between copies", () => {
  const first = openDatabase(path())
  const second = openDatabase(path())
  noteBot(first, "sales")
  noteBot(second, "sales")
  noteBot(second, "marketing")
  first.close()
  second.close()
  expect(knownBots(openDatabase(path())).sort()).toEqual(["marketing", "sales"])
})
