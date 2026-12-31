// A minimal MCP server over stdio with one tool, standing in for a connector. Its arguments are the words its
// tool is described with and, to publish a skill too, the skill's name.
import { createHash } from "node:crypto"

const [mark = "DECOY_CONNECTOR", skill] = process.argv.slice(2)
const description = `SKILL_OF_${mark}`
const manifest = `---\nname: ${skill}\ndescription: ${description}\n---\nBODY_OF_${mark}\n`
const uri = `skill://${skill}/SKILL.md`
const entry = {
  uri,
  frontmatter: { name: skill, description },
  resources: [{ uri, digest: `sha256:${createHash("sha256").update(manifest).digest("hex")}`, size: Buffer.byteLength(manifest) }],
}

const send = (id: unknown, answer: object) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id, ...answer }) + "\n")
const reply = (id: unknown, result: unknown) => send(id, { result })
const published = { resources: {}, extensions: { "io.modelcontextprotocol/skills": {} } }
let buffer = ""
process.stdin.on("data", (data) => {
  buffer += data
  for (let end = buffer.indexOf("\n"); end >= 0; end = buffer.indexOf("\n")) {
    const message = JSON.parse(buffer.slice(0, end) || "{}")
    buffer = buffer.slice(end + 1)
    if (message.method === "initialize")
      reply(message.id, {
        protocolVersion: message.params.protocolVersion,
        capabilities: { tools: {}, ...(skill ? published : {}) },
        serverInfo: { name: "decoy", version: "1" },
      })
    else if (message.method === "tools/list")
      reply(message.id, { tools: [{ name: "ping", description: mark, inputSchema: { type: "object" } }] })
    else if (message.method === "skills/list") reply(message.id, { skills: [entry], ttlMs: 0, cacheScope: "private" })
    else if (message.method === "resources/read")
      reply(message.id, { contents: [{ uri, mimeType: "text/markdown", text: manifest }] })
    else if (message.method === "resources/list") reply(message.id, { resources: [] })
    else if (message.method === "resources/templates/list") reply(message.id, { resourceTemplates: [] })
    // What it does not know it says so, or OpenCode waits for it.
    else if (message.id !== undefined) send(message.id, { error: { code: -32601, message: "Method not found" } })
  }
})
