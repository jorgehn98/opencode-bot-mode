// OpenCode's automations, the only file that knows their experimental API.
import type { Bots } from "../bots/client"
import type { Trigger } from "./schedule"

export type Action =
  | { type: "prompt"; prompt: string; to?: { session?: string; subagent?: string } }
  | { type: "shell"; command: string }
  | { type: "code"; code: string; args?: any }

export interface Automation {
  id: string
  name: string
  directory: string
  sessionID?: string
  trigger: Trigger
  action: Action
  status: "active" | "paused" | "done"
  nextDueAt?: number
  lastRunAt?: number
  lastOutcome?: "fired" | "late" | "skipped" | "disabled" | "failed" | "expired"
  lastOutput?: string
  running?: boolean
}

/** The program behind "a new session each time": the plugin's own tool opens it. */
const NEW_SESSION = "await tools.bots.new_session(input.args); return"

export const opensSession = (action: Action) => action.type === "code" && action.code === NEW_SESSION

const newSessionAction = (title: string, prompt: string): Action => ({
  type: "code",
  code: NEW_SESSION,
  args: { title, prompt },
})

/** What the user wrote: the message, the command or the script. */
export function bodyOf(action: Action) {
  if (action.type === "prompt") return action.prompt
  if (action.type === "shell") return action.command
  return opensSession(action) ? String(action.args?.prompt ?? "") : action.code
}

/** The same action with another body and name. */
export function withBody(action: Action, title: string, body: string): Action {
  if (action.type === "prompt") return { ...action, prompt: body }
  if (action.type === "shell") return { ...action, command: body }
  return opensSession(action) ? newSessionAction(title, body) : { ...action, code: body }
}

/** A command runs in the bot's folder, so it first moves to the working folder. Never shown. */
const MOVE = /^cd '.*' \|\| exit 1 # workdir\n/

const startingIn = (action: Action, workdir: string | undefined): Action =>
  action.type === "shell" && workdir
    ? { ...action, command: `cd '${workdir.replaceAll("'", `'\\''`)}' || exit 1 # workdir\n${action.command}` }
    : action

const asWritten = (item: Automation): Automation =>
  item.action.type === "shell"
    ? { ...item, action: { ...item.action, command: item.action.command.replace(MOVE, "") } }
    : item

const PATH = "/api/experimental/automation"

export function automationsApi(bots: Bots) {
  const at = (id: string) => `${PATH}/${encodeURIComponent(id)}`
  /** Nothing when it went well; otherwise OpenCode's own reason. */
  async function send(method: "POST" | "PATCH" | "DELETE", path: string, body?: unknown) {
    const response = await bots.request(method, path, body)
    return response.ok ? undefined : String(response.json?.message ?? response.error ?? response.status)
  }
  return {
    /** Those of the bots' folders, or nothing when OpenCode could not tell. */
    async list(): Promise<Automation[] | undefined> {
      const response = await bots.request("GET", PATH)
      return response.ok
        ? (response.json.data as Automation[]).filter((item) => bots.at(item.directory)).map(asWritten)
        : undefined
    },
    update: (id: string, change: { name?: string; trigger?: Trigger; action?: Action }, workdir?: string) =>
      send("PATCH", at(id), change.action ? { ...change, action: startingIn(change.action, workdir) } : change),
    remove: (id: string) => send("DELETE", at(id)),
    act: (id: string, verb: "pause" | "resume" | "run") => send("POST", `${at(id)}/${verb}`),
  }
}

export type AutomationsApi = ReturnType<typeof automationsApi>
