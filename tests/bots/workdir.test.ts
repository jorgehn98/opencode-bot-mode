import { expect, test } from "bun:test"
import { inFolder } from "../../server/bots/workdir"

test("commands, searches and relative paths start in the working folder; an absolute path stays", () => {
  expect(inFolder("shell", { command: "ls" }, "/work")).toEqual({ command: "ls", workdir: "/work" })
  expect(inFolder("grep", { pattern: "x", path: "src" }, "/work")).toEqual({ pattern: "x", path: "/work/src" })
  expect(inFolder("write", { path: "a.txt" }, "/work")).toEqual({ path: "/work/a.txt" })
  expect(inFolder("read", { path: "/elsewhere/a" }, "/work")).toEqual({ path: "/elsewhere/a" })
  expect(inFolder("read", { path: "~/a" }, "/work")).toEqual({ path: "~/a" })
  expect(inFolder("patch", { patchText: "*** Add File: a.txt\n+x" }, "/work")).toEqual({ patchText: "*** Add File: /work/a.txt\n+x" })
  const other = { path: "a" }
  expect(inFolder("mail_send", other, "/work")).toBe(other)
})
