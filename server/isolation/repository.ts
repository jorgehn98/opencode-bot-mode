// In a repository, such as one of dotfiles over `~/.config`, OpenCode takes a bot's folder for a part of it:
// the rest of the repository is then not outside the folder, and is written without asking. A repository of
// its own keeps the folder a project apart.
import { execFileSync } from "node:child_process"
import { existsSync } from "node:fs"
import { dirname, join } from "node:path"

const isRepository = (directory: string) => [".git", ".hg"].some((name) => existsSync(join(directory, name)))

/** Only under a repository: elsewhere, one more would change what OpenCode shows of every bot's sessions. */
export function ownRepository(directory: string) {
  if (isRepository(directory)) return
  let above = dirname(directory)
  while (!isRepository(above)) {
    if (above === dirname(above)) return
    above = dirname(above)
  }
  try {
    // Were OpenCode started from a git command, these would send `init` elsewhere.
    const { GIT_DIR, GIT_WORK_TREE, ...env } = process.env
    execFileSync("git", ["init", "--quiet"], { cwd: directory, env, stdio: "pipe", timeout: 10000 })
  } catch (error) {
    console.error(`opencode-bot-mode: could not make ${directory} a repository`, error)
  }
}
