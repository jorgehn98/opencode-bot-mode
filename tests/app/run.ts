// Runs the walkthroughs against the real OpenCode, all at once, each in a throwaway sandbox of its own:
// no network, its own HOME, a fake model and a virtual compositor.
//
//   bun tests/app/run.ts [scenario...] [--dark] [--keep]
//
// BOT_MODE_SHOTS names a folder to copy the screenshots to.
//
// Needs Linux with bwrap, kwin_wayland and dbus-run-session, the `opencode` and `engram` CLIs on PATH and
// the Desktop AppImage (OPENCODE_APPIMAGE, or ~/.local/opt/opencode/opencode-desktop-linux-x86_64.AppImage).
import { existsSync, mkdirSync, mkdtempSync, realpathSync, renameSync, rmSync, statSync } from "node:fs"
import { homedir, tmpdir } from "node:os"
import { dirname, join, resolve } from "node:path"

const args = process.argv.slice(2)
const keep = args.includes("--keep")
const named = args.filter((arg) => !arg.startsWith("--"))
const scenarios = named.length ? named : ["aislamiento", "herramientas", "uso"]
const repo = resolve(import.meta.dirname, "../..")

function need(program: string) {
  const found = Bun.which(program)
  if (!found) throw new Error(`Missing program: ${program}`)
  return realpathSync(found)
}

/** Extracts the AppImage once per build into the cache, outside the repository. */
async function application() {
  const image = process.env.OPENCODE_APPIMAGE ?? join(homedir(), ".local/opt/opencode/opencode-desktop-linux-x86_64.AppImage")
  if (!existsSync(image)) throw new Error(`OpenCode AppImage not found at ${image}. Set OPENCODE_APPIMAGE.`)
  const cache = join(process.env.XDG_CACHE_HOME ?? join(homedir(), ".cache"), "opencode-bot-mode-tests")
  const { size, mtimeMs } = statSync(image)
  const target = join(cache, `app-${size}-${Math.floor(mtimeMs)}`)
  if (!existsSync(join(target, "squashfs-root/usr/bin/opencode"))) {
    mkdirSync(cache, { recursive: true })
    const staging = mkdtempSync(join(cache, "extract-"))
    const extracted = Bun.spawnSync([realpathSync(image), "--appimage-extract"], { cwd: staging, stdout: "ignore" })
    if (extracted.exitCode !== 0) throw new Error("Could not extract the AppImage")
    renameSync(staging, target)
  }
  return join(target, "squashfs-root")
}

const app = await application()

/** One scenario in a sandbox of its own. */
async function run(scenario: string) {
  const root = mkdtempSync(join(tmpdir(), "bot-mode-app-"))
  const home = join(root, "home")
  const out = join(root, "out")
  mkdirSync(home)
  mkdirSync(out)

  // prettier-ignore
  const sandbox = [
    need("bwrap"), "--unshare-all", "--die-with-parent", "--new-session",
    "--ro-bind", "/usr", "/usr", "--symlink", "usr/bin", "/bin", "--symlink", "usr/bin", "/sbin",
    "--symlink", "usr/lib", "/lib", "--symlink", "usr/lib64", "/lib64",
    "--ro-bind", "/etc", "/etc", "--proc", "/proc", "--dev", "/dev", "--dev-bind-try", "/dev/dri", "/dev/dri",
    "--ro-bind-try", "/sys", "/sys", "--tmpfs", "/tmp", "--tmpfs", "/run",
    "--bind", home, "/h", "--bind", out, "/out", "--ro-bind", repo, "/plugin", "--ro-bind", app, "/app",
    "--ro-bind", need("opencode"), "/oc/opencode", "--ro-bind", realpathSync(process.execPath), "/oc/bun",
    "--ro-bind", need("engram"), "/oc/engram",
    "--clearenv", "--setenv", "HOME", "/h", "--setenv", "PATH", "/h/bin:/oc:/usr/bin",
    "--setenv", "XDG_RUNTIME_DIR", "/run/user", "--setenv", "LANG", "es_ES.UTF-8", "--setenv", "TZ", "Europe/Madrid",
    "--setenv", "OPENCODE_DISABLE_AUTOUPDATE", "1",
    "--setenv", "BOT_MODE_SCHEME", args.includes("--dark") ? "dark" : "light",
    "--chdir", "/h",
    // The desktop session bus and its portals are noisy; keep their output out of the report.
    "bash", "-c", 'exec dbus-run-session -- bun /plugin/tests/app/inside.ts "$@" 2>/out/session.log', "inside",
    scenario, ...(keep ? ["--keep"] : []),
  ]

  const limit = keep ? 3600 : 600
  const child = Bun.spawn([need("timeout"), "--kill-after=10", String(limit), ...sandbox], {
    stdout: keep ? "inherit" : "pipe",
    stderr: "inherit",
  })
  // Kept apart while they run together, and printed whole.
  const output = keep ? "" : await new Response(child.stdout as ReadableStream).text()
  const code = await child.exited
  console.log(`\n=== ${scenario}\n${output}`)
  const shots = process.env.BOT_MODE_SHOTS
  if (shots) {
    mkdirSync(shots, { recursive: true })
    for (const name of new Bun.Glob("*.png").scanSync(out)) await Bun.write(join(shots, name), Bun.file(join(out, name)))
  }
  if (code === 0 && !keep) rmSync(root, { recursive: true, force: true })
  else console.log(`kept for inspection: ${root}`)
  return code
}

const results = await Promise.all(
  scenarios.map(async (scenario) => `${(await run(scenario)) === 0 ? "PASS" : "FAIL"} ${scenario}`),
)
console.log(`\n${results.join("\n")}`)
process.exit(results.some((result) => result.startsWith("FAIL")) ? 1 : 0)
