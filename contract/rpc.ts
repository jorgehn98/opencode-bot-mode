// What the interface may ask of the server, as the server registers it. Its types are in `types.ts`,
// which is where the shapes are checked: here the schemas are open.
import { Rpc } from "@opencode/plugin/rpc"

const open = { type: "object" as const }
const failure = { type: "object" as const, properties: {} }
const errors = { invalid: failure, name_taken: failure, broken: failure, missing: failure }
const method = () => ({ input: open, output: open, errors })
const event = () => ({ schema: open })

export const BotMode = Rpc.define({
  id: "bot-mode",
  methods: {
    list: method(),
    create: method(),
    get: method(),
    update: method(),
    remove: method(),
    sessions: method(),
    group: method(),
    removeGroup: method(),
    library: method(),
    assign: method(),
    common: method(),
    image: method(),
    cards: method(),
    saveCard: method(),
    commentCard: method(),
    removeCard: method(),
  },
  events: { changed: event(), cards: event() },
})
