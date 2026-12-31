// Entry point inside the sandbox: fake model, OpenCode service and one scenario.
import { mkdirSync } from "node:fs"
import { current } from "./desktop"
import { startModel } from "./model"

const [name, ...flags] = process.argv.slice(2)
mkdirSync(process.env.XDG_RUNTIME_DIR!, { recursive: true, mode: 0o700 })
const model = startModel(9911)

const scenario = await import(`./scenarios/${name}.ts`)
let failed = false
try {
  await scenario.run({ model, keep: flags.includes("--keep") })
  console.log(`PASS ${name}`)
} catch (error) {
  failed = true
  console.log(`FAIL ${name}\n`, error)
  await current?.shot("failure").catch(() => {})
}

if (flags.includes("--keep")) {
  // Exploration: run shell commands sent to /out/exec.sock until the sandbox is stopped.
  console.log("waiting; POST a shell command to /out/exec.sock")
  Bun.serve({
    unix: "/out/exec.sock",
    async fetch(request: Request) {
      const command = await request.text()
      const child = Bun.spawn(["bash", "-c", command], { stdout: "pipe", stderr: "pipe" })
      const [out, err] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text()])
      return new Response(out + err)
    },
  })
  await new Promise(() => {})
}

model.stop()
// The service and compositor die with the sandbox.
process.exit(failed ? 1 : 0)
