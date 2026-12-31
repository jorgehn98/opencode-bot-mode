import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, beforeEach } from "bun:test"

/** A fresh folder for each test, removed afterwards. */
export function temporaryFolder() {
  let folder = ""
  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), "bot-mode-"))
  })
  afterEach(() => rmSync(folder, { recursive: true, force: true }))
  return () => folder
}
