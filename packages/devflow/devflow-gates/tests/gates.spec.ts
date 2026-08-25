// Gate behavior on the transition waterfall: configured edges run their
// commands through ctx.shell before the commit, a failing command vetoes with
// a bounded output summary, card overrides replace the global edge list, and
// invalid configuration fails the load.
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { ShellExecutor } from '@deepseek-ai/dsh-shell'
import type { ShellExecRequest, ShellExecSpec, ShellProcess, ShellRunResult } from '@deepseek-ai/dsh-shell'
import { DevflowCardId } from '@deepseek-ai/dsh-devflow'
import type { DevActor, TransitionResult } from '@deepseek-ai/dsh-devflow'
import FilesystemDevflowStore from '@deepseek-ai/dsh-devflow-filesystem'
import * as DevflowGates from '@deepseek-ai/dsh-devflow-gates'

const HUMAN: DevActor = { kind: 'human', name: 'byclaw' }

/** Scripted executor: exit codes and output keyed by command string. */
class ScriptedExecutor extends ShellExecutor {
  readonly ran: string[] = []
  constructor(
    ctx: Context,
    private readonly script: Record<string, { exitCode: number | null; stdout?: string; stderr?: string }>,
  ) {
    super(ctx)
  }

  resolve(request: ShellExecRequest): ShellExecSpec {
    return {
      command: request.command,
      workdir: request.workdir ?? '/scripted',
      timeoutMs: request.timeoutMs ?? 1000,
      stdoutMaxBytes: request.stdoutMaxBytes ?? 64_000,
    }
  }

  run(spec: ShellExecSpec): Promise<ShellRunResult> {
    this.ran.push(spec.command)
    const entry = this.script[spec.command]
    if (entry === undefined) throw new Error(`unscripted gate command: ${spec.command}`)
    return Promise.resolve({
      exitCode: entry.exitCode,
      signal: entry.exitCode === null ? 'SIGKILL' : null,
      timedOut: false,
      aborted: false,
      timeoutMs: spec.timeoutMs,
      stdout: { text: entry.stdout ?? '', truncated: false },
      stderr: { text: entry.stderr ?? '', truncated: false },
    })
  }

  start(): ShellProcess {
    throw new Error('gates never start background processes')
  }
}

let root: string | undefined
let context: Context | undefined

afterEach(async () => {
  await context?.fiber.dispose()
  context = undefined
  if (root !== undefined) await rm(root, { recursive: true, force: true })
  root = undefined
})

async function writeCard(id: string, journalLines: string[]): Promise<void> {
  const dir = join(root!, 'tasks', id)
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, 'card.md'), `---\ntitle: Card ${id}\n---\nbody\n`)
  await writeFile(join(dir, 'journal.jsonl'), journalLines.join('\n') + '\n')
}

const DEVELOPING = [
  '{"rev":1,"at":"t1","type":"created","by":{"kind":"human"}}',
  '{"rev":2,"at":"t2","type":"transition","from":"draft","to":"designing"}',
  '{"rev":3,"at":"t3","type":"transition","from":"designing","to":"ready"}',
  '{"rev":4,"at":"t4","type":"transition","from":"ready","to":"developing"}',
]

interface Booted {
  store: FilesystemDevflowStore
  shell: ScriptedExecutor
}

async function boot(
  script: Record<string, { exitCode: number | null; stdout?: string; stderr?: string }>,
  config: DevflowGates.Config,
): Promise<Booted> {
  root ??= await mkdtemp(join(tmpdir(), 'dsh-devflow-gates-'))
  const ctx = new Context()
  context = ctx
  let shell!: ScriptedExecutor
  await ctx.plugin((child: Context) => {
    shell = new ScriptedExecutor(child, script)
  })
  await ctx.plugin(FilesystemDevflowStore, { root }).await()
  await ctx.plugin(DevflowGates, config).await()
  return { store: ctx.get('devflow') as FilesystemDevflowStore, shell }
}

function move(store: FilesystemDevflowStore, id: string, to: 'reviewing' | 'testing', rev: number): Promise<TransitionResult> {
  return store.transition(store.resolve({ id: DevflowCardId(id), to, expectedRevision: rev, by: HUMAN }))
}

describe('devflow-gates', () => {
  it('runs the configured edge commands and lets a green gate commit', async () => {
    root = await mkdtemp(join(tmpdir(), 'dsh-devflow-gates-'))
    await writeCard('0001-a', DEVELOPING)
    const { store, shell } = await boot(
      { 'test-a': { exitCode: 0 }, 'lint-a': { exitCode: 0 } },
      { edges: { 'developing->reviewing': ['test-a', 'lint-a'] } },
    )
    const result = await move(store, '0001-a', 'reviewing', 4)
    expect(result.ok).toBe(true)
    expect(shell.ran).toEqual(['test-a', 'lint-a'])
  })

  it('vetoes on a failing command with the output summary in the reason, before the commit', async () => {
    root = await mkdtemp(join(tmpdir(), 'dsh-devflow-gates-'))
    await writeCard('0002-b', DEVELOPING)
    const { store, shell } = await boot(
      { 'test-b': { exitCode: 1, stdout: '1 test failed', stderr: 'assertion error' }, 'lint-b': { exitCode: 0 } },
      { edges: { 'developing->reviewing': ['test-b', 'lint-b'] } },
    )
    const result = await move(store, '0002-b', 'reviewing', 4)
    expect(result).toMatchObject({ ok: false, code: 'vetoed' })
    const message = (result as { message: string }).message
    expect(message).toContain('gate command failed: test-b (exit 1)')
    expect(message).toContain('assertion error')
    expect(message).toContain('1 test failed')
    expect(shell.ran).toEqual(['test-b']) // later commands are not run
    const journal = await readFile(join(root, 'tasks', '0002-b', 'journal.jsonl'), 'utf8')
    expect(journal.trim().split('\n')).toHaveLength(4) // no commit
  })

  it('describes a killed gate command and an empty output', async () => {
    root = await mkdtemp(join(tmpdir(), 'dsh-devflow-gates-'))
    await writeCard('0003-c', DEVELOPING)
    const { store } = await boot(
      { 'killed-c': { exitCode: null } },
      { edges: { 'developing->reviewing': ['killed-c'] } },
    )
    const result = await move(store, '0003-c', 'reviewing', 4)
    expect((result as { message: string }).message).toContain('killed-c (killed): no output')
  })

  it('truncates a long failure summary at the configured cap', async () => {
    root = await mkdtemp(join(tmpdir(), 'dsh-devflow-gates-'))
    await writeCard('0004-d', DEVELOPING)
    const { store } = await boot(
      { 'noisy-d': { exitCode: 2, stdout: 'x'.repeat(500) } },
      { edges: { 'developing->reviewing': ['noisy-d'] }, maxFailureOutputChars: 100 },
    )
    const result = await move(store, '0004-d', 'reviewing', 4)
    const message = (result as { message: string }).message
    expect(message).toContain('x'.repeat(100) + '… (truncated)')
    expect(message).not.toContain('x'.repeat(101))
  })

  it('lets a card-scoped override replace the global edge list', async () => {
    root = await mkdtemp(join(tmpdir(), 'dsh-devflow-gates-'))
    await writeCard('0005-e', DEVELOPING)
    await writeCard('0006-f', DEVELOPING)
    const { store, shell } = await boot(
      { 'global-gate': { exitCode: 0 }, 'card-gate': { exitCode: 0 } },
      {
        edges: { 'developing->reviewing': ['global-gate'] },
        cards: { '0006-f': { 'developing->reviewing': ['card-gate'] } },
      },
    )
    expect((await move(store, '0005-e', 'reviewing', 4)).ok).toBe(true)
    expect((await move(store, '0006-f', 'reviewing', 4)).ok).toBe(true)
    expect(shell.ran).toEqual(['global-gate', 'card-gate'])
  })

  it('passes ungated edges through untouched', async () => {
    root = await mkdtemp(join(tmpdir(), 'dsh-devflow-gates-'))
    await writeCard('0007-g', DEVELOPING)
    const { store, shell } = await boot({}, { edges: { 'testing->done': ['never-run'] } })
    expect((await move(store, '0007-g', 'reviewing', 4)).ok).toBe(true)
    expect(shell.ran).toEqual([])
  })

  it.each([
    { label: 'a malformed edge key', config: { edges: { 'developing=>reviewing': ['x'] } }, message: 'invalid edge "developing=>reviewing"' },
    { label: 'an unknown stage name', config: { edges: { 'developing->shipping': ['x'] } }, message: 'invalid edge "developing->shipping"' },
    { label: 'a bad card override key', config: { cards: { '0001-a': { 'nope': ['x'] } } }, message: 'cards["0001-a"] names invalid edge "nope"' },
    { label: 'a non-positive output cap', config: { maxFailureOutputChars: 0 }, message: 'maxFailureOutputChars must be a positive integer' },
  ])('fails the load on $label', async ({ config, message }) => {
    root = await mkdtemp(join(tmpdir(), 'dsh-devflow-gates-'))
    const ctx = new Context()
    context = ctx
    await ctx.plugin((child: Context) => { void new ScriptedExecutor(child, {}) })
    await expect(ctx.plugin(DevflowGates, config as DevflowGates.Config)).rejects.toThrow(message)
  })

  it('applies its defaults under direct application outside Loader normalization', async () => {
    root = await mkdtemp(join(tmpdir(), 'dsh-devflow-gates-'))
    await writeCard('0009-i', DEVELOPING)
    const ctx = new Context()
    context = ctx
    let shell!: ScriptedExecutor
    await ctx.plugin((child: Context) => {
      shell = new ScriptedExecutor(child, {})
    })
    await ctx.plugin(FilesystemDevflowStore, { root }).await()
    await ctx.plugin((child: Context) => {
      DevflowGates.apply(child, {})
    })
    const store = ctx.get('devflow') as FilesystemDevflowStore
    expect((await move(store, '0009-i', 'reviewing', 4)).ok).toBe(true)
    expect(shell.ran).toEqual([])
  })

  it('unregisters its listener when the fiber disposes (HMR safety)', async () => {
    root = await mkdtemp(join(tmpdir(), 'dsh-devflow-gates-'))
    await writeCard('0008-h', DEVELOPING)
    const ctx = new Context()
    context = ctx
    let shell!: ScriptedExecutor
    await ctx.plugin((child: Context) => {
      shell = new ScriptedExecutor(child, { 'gate-h': { exitCode: 1 } })
    })
    await ctx.plugin(FilesystemDevflowStore, { root }).await()
    const gates = ctx.plugin(DevflowGates, { edges: { 'developing->reviewing': ['gate-h'] } })
    await gates.await()
    const store = ctx.get('devflow') as FilesystemDevflowStore
    expect((await move(store, '0008-h', 'reviewing', 4)).ok).toBe(false)
    await gates.dispose()
    expect((await move(store, '0008-h', 'reviewing', 4)).ok).toBe(true)
    expect(shell.ran).toEqual(['gate-h'])
  })
})
