import { existsSync } from "node:fs"
import { join } from "node:path"
import { expect, test } from "bun:test"
import { updateCommon } from "../../server/bots/common"
import { createBot, trashBot } from "../../server/bots/store"
import { reviewer } from "../../server/memory/review"
import { openDatabase } from "../../server/storage/database"
import { write } from "../../server/storage/files"
import { temporaryFolder } from "../temporary"

const folder = temporaryFolder()

test("a bot removed while the model reviews its memory does not come back", async () => {
  const root = folder()
  const db = openDatabase(join(root, "bots.db"))
  const bot = createBot(root, { name: "Writer", description: "" }, (directory) => write(join(directory, "opencode.json"), "{}"))
  updateCommon(root, { review: true })
  let generated = 0
  const ctx = {
    session: {
      list: async () => ({ data: [{ id: "s", time: { updated: Date.now() + 1000 } }] }),
      context: async () => [{ type: "user", text: "Remember this" }],
    },
    experimental: { generate: { text: async () => (generated++, trashBot(root, bot), { text: "New memory" }) } },
  }
  const review = reviewer(ctx, root, () => db)
  // The first look only says where to count from.
  await review()
  db.run("UPDATE reviews SET last = 0, tried = 0")
  await review()
  expect(generated).toBe(1)
  expect(existsSync(join(root, "bots", bot))).toBe(false)
})

test("switched off while a model reviews: nothing is written, and no other bot is sent", async () => {
  const root = folder()
  const db = openDatabase(join(root, "bots.db"))
  const bots = ["One", "Two"].map((name) => createBot(root, { name, description: "" }, (directory) => write(join(directory, "opencode.json"), "{}")))
  updateCommon(root, { review: true })
  let generated = 0
  const ctx = {
    session: {
      list: async () => ({ data: [{ id: "s", time: { updated: Date.now() + 1000 } }] }),
      context: async () => [{ type: "user", text: "Remember this" }],
    },
    experimental: { generate: { text: async () => (generated++, updateCommon(root, { review: false }), { text: "New memory" }) } },
  }
  const review = reviewer(ctx, root, () => db)
  await review()
  db.run("UPDATE reviews SET last = 0, tried = 0")
  await review()
  expect(generated).toBe(1)
  for (const bot of bots) expect(existsSync(join(root, "bots", bot, "MEMORY.md"))).toBe(false)
})
