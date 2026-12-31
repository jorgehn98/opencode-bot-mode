import { expect, test } from "bun:test"
import { homedir } from "node:os"
import { join } from "node:path"
import { botsFolder, dataFolder } from "../../server/storage/folders"

test("bots live beside OpenCode's settings and data, wherever the XDG variables put them", () => {
  const before = { config: process.env.XDG_CONFIG_HOME, data: process.env.XDG_DATA_HOME }
  delete process.env.XDG_CONFIG_HOME
  delete process.env.XDG_DATA_HOME
  expect(botsFolder()).toBe(join(homedir(), ".config", "opencode-bots"))
  expect(dataFolder()).toBe(join(homedir(), ".local", "share", "opencode-bots"))
  process.env.XDG_CONFIG_HOME = "/elsewhere/config"
  process.env.XDG_DATA_HOME = "/elsewhere/data"
  expect(botsFolder()).toBe(join("/elsewhere/config", "opencode-bots"))
  expect(dataFolder()).toBe(join("/elsewhere/data", "opencode-bots"))
  for (const [name, value] of [["XDG_CONFIG_HOME", before.config], ["XDG_DATA_HOME", before.data]] as const)
    if (value === undefined) delete process.env[name]
    else process.env[name] = value
})
