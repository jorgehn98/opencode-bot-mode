import { expect, test } from "bun:test"
import { addIdentity, instructions } from "../../server/bots/identity"

test("sends only what is written", () => {
  expect(instructions({ rules: ["", "  "], name: "Sales", soul: "\n", memory: "" })).toBe("Your name is Sales.")
  const request = { system: [] as Array<{ type: "text"; text: string }>, }
  addIdentity(request, instructions({ rules: ["Common", "Group"], name: "Sales", memory: "Ana" }))
  expect(request.system[0]!.text).toBe("Common\n\nGroup\n\nYour name is Sales.\n\nAlways keep in mind (MEMORY.md; add to it only when the user asks):\n\nAna")
})
