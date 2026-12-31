// Where bots and what is known about them live, found as OpenCode finds its own folders: by the XDG
// variables on every system.
import { homedir } from "node:os"
import { join } from "node:path"

const NAME = "opencode-bots"
const base = (variable: string, ...otherwise: string[]) => process.env[variable] || join(homedir(), ...otherwise)

/** The folder of bots, groups and what they can be given, which the user may edit. */
export const botsFolder = () => join(base("XDG_CONFIG_HOME", ".config"), NAME)

/** The folder of what only the plugin writes. */
export const dataFolder = () => join(base("XDG_DATA_HOME", ".local", "share"), NAME)
