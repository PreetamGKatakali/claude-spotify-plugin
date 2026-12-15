// A `$` for the system tests: each call does for real what Claude Code does for it, on this
// computer (programs run, a store in memory, real timers). Only the calls the tested code
// makes are here.
import { spawn } from 'node:child_process'

export type Os = 'macos' | 'windows' | 'linux'

type Ran = { exitCode: number; stdout: string; stderr: string; isStdoutTruncated: false; isStderrTruncated: false }
type RunInit = { env?: Record<string, string>; stdin?: string; timeoutMs?: number }

function run(argv: readonly string[], init: RunInit = {}): Promise<Ran> {
  return new Promise((resolve, reject) => {
    const child = spawn(argv[0] ?? '', argv.slice(1), { env: { ...process.env, ...init.env }, windowsHide: true })
    let stdout = ''
    let stderr = ''
    const timer = setTimeout(() => {
      child.kill()
      reject(new Error(`${argv[0]} still running after ${init.timeoutMs ?? 30_000} ms`))
    }, init.timeoutMs ?? 30_000)
    child.stdout.on('data', (d: Buffer) => (stdout += d.toString()))
    child.stderr.on('data', (d: Buffer) => (stderr += d.toString()))
    child.on('error', err => {
      clearTimeout(timer)
      reject(err)
    })
    child.on('close', code => {
      clearTimeout(timer)
      resolve({ exitCode: code ?? -1, stdout, stderr, isStdoutTruncated: false, isStderrTruncated: false })
    })
    child.stdin.end(init.stdin ?? '')
  })
}

type Piece = { stream: 'stdout' | 'stderr'; text: string }

/** A child's output piece by piece, as $.process.spawn streams it; leaving the loop kills it. */
async function* stream(argv: readonly string[]): AsyncGenerator<Piece, { code: number | null; signal: string | null }> {
  const child = spawn(argv[0] ?? '', argv.slice(1), { windowsHide: true })
  const queue: Piece[] = []
  let wake: (() => void) | undefined
  let ended: { code: number | null; signal: string | null } | null = null
  let failed: Error | null = null
  const nudge = () => wake?.()
  child.stdout.on('data', (d: Buffer) => (queue.push({ stream: 'stdout', text: d.toString() }), nudge()))
  child.stderr.on('data', (d: Buffer) => (queue.push({ stream: 'stderr', text: d.toString() }), nudge()))
  child.on('error', err => ((failed = err), nudge()))
  child.on('close', (code, signal) => ((ended = { code, signal }), nudge()))
  child.stdin.end()
  try {
    for (;;) {
      const piece = queue.shift()
      if (piece !== undefined) {
        yield piece
        continue
      }
      if (failed !== null) throw failed
      if (ended !== null) return ended
      await new Promise<void>(resolve => (wake = resolve))
      wake = undefined
    }
  } finally {
    if (ended === null) child.kill()
  }
}

export function realSystem(os: Os) {
  const store = new Map<string, unknown>()
  const toasts: string[] = []
  const $ = {
    session: { info: async () => ({ platform: os, transcriptPath: '' }) },
    process: { run, spawn: ({ argv }: { argv: readonly string[] }) => stream(argv) },
    clock: { after: (ms: number, fn: () => void) => void setTimeout(fn, ms) },
    ui: { toast: async (text: string) => void toasts.push(text) },
    store: {
      get: async (key: string) => store.get(key),
      set: async (key: string, value: unknown) => void store.set(key, value),
      delete: async (key: string) => void store.delete(key),
    },
    env: { get: async (name: string) => process.env[name] },
  }

  return { $: $ as never, store, toasts }
}
