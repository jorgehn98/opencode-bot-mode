// The few Bun APIs this project uses, declared here to avoid another dependency.
declare module "bun:sqlite" {
  export class Database {
    constructor(path: string, options?: { create?: boolean })
    run(sql: string): void
    query(sql: string): { get(...values: unknown[]): unknown; all(...values: unknown[]): unknown[]; run(...values: unknown[]): void }
    transaction<T>(work: () => T): { immediate(): T }
    close(): void
  }
}

declare module "bun:test" {
  export function test(name: string, run: () => unknown): void
  export function beforeEach(run: () => unknown): void
  export function afterEach(run: () => unknown): void
  export function expect(value: unknown): any
  export const mock: { module(name: string, factory: () => object): void }
}

interface BunFile {}

declare const Bun: {
  serve(options: object): { stop(force?: boolean): void }
  spawn(
    command: string[],
    options?: object,
  ): {
    stdin: { write(data: string): void; flush(): void }
    stdout: ReadableStream
    stderr: ReadableStream
    exited: Promise<number>
    kill(): void
  }
  spawnSync(command: string[], options?: object): { exitCode: number }
  sleep(ms: number): Promise<void>
  YAML: { parse(text: string): unknown }
  which(program: string): string | null
  write(path: string, data: BunFile): Promise<number>
  file(path: string): BunFile
  Glob: new (pattern: string) => { scanSync(directory: string): Iterable<string> }
}
