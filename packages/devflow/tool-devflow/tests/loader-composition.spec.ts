// REAL-composition proof: a cordis.yml booted through the actual Loader mounts
// the filesystem provider and the devflow tools, and the model-facing calls
// read journal-derived state end to end — including the fail-loud journal path
// surfacing as a tool error and provider misconfiguration failing the boot.
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import Loader from '@deepseek-ai/cordis-plugin-loader'
import Include from '@deepseek-ai/cordis-plugin-include'
import { CallId } from '@deepseek-ai/dsh-llm'
import AgentRegistry from '@deepseek-ai/dsh-agent'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import ToolRuntime from '@deepseek-ai/dsh-tools'
import FilesystemDevflowStore from '@deepseek-ai/dsh-devflow-filesystem'
import * as ToolDevflow from '@deepseek-ai/dsh-tool-devflow'

let root: string | undefined
let context: Context | undefined

afterEach(async () => {
  await context?.fiber.dispose()
  context = undefined
  if (root !== undefined) await rm(root, { recursive: true, force: true })
  root = undefined
})

async function writeCard(devflowRoot: string, id: string, cardFile: string, journal: string): Promise<void> {
  const dir = join(devflowRoot, 'tasks', id)
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, 'card.md'), cardFile)
  await writeFile(join(dir, 'journal.jsonl'), journal)
}

async function boot(rootLine: string): Promise<Context> {
  root = await mkdtemp(join(tmpdir(), 'dsh-devflow-loader-'))
  const configPath = join(root, 'cordis.yml')
  await writeFile(configPath, [
    "- name: '@deepseek-ai/dsh-agent'",
    "- name: '@deepseek-ai/dsh-system-prompt'",
    "- name: '@deepseek-ai/dsh-tools'",
    "- name: '@deepseek-ai/dsh-devflow-filesystem'",
    '  config:',
    rootLine,
    "- name: '@deepseek-ai/dsh-tool-devflow'",
    '',
  ].join('\n'))

  const ctx = new Context()
  context = ctx
  ctx.baseUrl = pathToFileURL(root).href + '/'
  await ctx.plugin(Loader)
  ctx.loader.builtins.include = Include
  const modules = new Map<string, unknown>([
    ['@deepseek-ai/dsh-agent', AgentRegistry],
    ['@deepseek-ai/dsh-system-prompt', SystemPrompt],
    ['@deepseek-ai/dsh-tools', ToolRuntime],
    ['@deepseek-ai/dsh-devflow-filesystem', FilesystemDevflowStore],
    ['@deepseek-ai/dsh-tool-devflow', ToolDevflow],
  ])
  ctx.loader.internal = {
    version: 'v2',
    async import(specifier: string) {
      if (!modules.has(specifier)) throw new Error(`unexpected Loader import: ${specifier}`)
      return modules.get(specifier)
    },
  } as unknown as NonNullable<typeof ctx.loader.internal>
  await ctx.loader.create({ name: 'cordis:include', config: { path: pathToFileURL(configPath).href } })
  await ctx.loader.await()
  return ctx
}

function resultText(result: { content: { type: string; text?: string }[] }): string {
  return result.content.filter(block => block.type === 'text').map(block => block.text).join('')
}

async function execute(ctx: Context, name: string, args: object): Promise<{ isError: boolean | undefined; text: string }> {
  const result = await ctx.tools.execute({
    signal: new AbortController().signal,
    callId: CallId(`devflow-${name}`),
    name,
    arguments: args,
  })
  return { isError: result.isError, text: resultText(result) }
}

describe('tool-devflow real Loader composition through cordis.yml', () => {
  it('lists and shows journal-derived card state end to end', async () => {
    const devflowRoot = await mkdtemp(join(tmpdir(), 'dsh-devflow-data-'))
    try {
      await writeCard(
        devflowRoot,
        '0042-retry-backoff',
        // The projection deliberately drifts (stage: draft); the journal must win.
        '---\ntitle: Add retry backoff jitter\nstage: draft\nstageRevision: 1\n---\n\n## Requirement\nFull jitter.\n',
        [
          '{"rev":1,"at":"t1","type":"created","by":{"kind":"human","name":"byclaw"}}',
          '{"rev":2,"at":"t2","type":"transition","from":"draft","to":"designing","by":{"kind":"agent","session":"s1"}}',
        ].join('\n') + '\n',
      )
      await writeCard(
        devflowRoot,
        '0043-blocked-card',
        '---\ntitle: Blocked work\n---\n\nWaiting.\n',
        [
          '{"rev":1,"at":"t1","type":"created","by":{"kind":"human"}}',
          '{"rev":2,"at":"t2","type":"transition","from":"draft","to":"blocked","reason":"external dependency"}',
        ].join('\n') + '\n',
      )
      const ctx = await boot(`    root: ${JSON.stringify(devflowRoot)}`)

      const schemas = ctx.tools.schemas().map(schema => schema.name)
      expect(schemas).toContain('devflow_list')
      expect(schemas).toContain('devflow_show')

      const list = await execute(ctx, 'devflow_list', {})
      expect(list.isError).toBe(false)
      expect(list.text).toContain('0042-retry-backoff [designing] Add retry backoff jitter')

      const filtered = await execute(ctx, 'devflow_list', { stage: 'done' })
      expect(filtered.text).toBe('No devflow cards.')

      const blocked = await execute(ctx, 'devflow_show', { id: '0043-blocked-card' })
      expect(blocked.isError).toBe(false)
      expect(blocked.text).toContain('[blocked] Blocked work')

      const show = await execute(ctx, 'devflow_show', { id: '0042-retry-backoff' })
      expect(show.isError).toBe(false)
      expect(show.text).toContain('[designing] Add retry backoff jitter (rev 2)')
      expect(show.text).toContain('Full jitter.')

      // Render intent is part of the tool design: generic read cards, pure of args.
      expect(ctx.tools.get('devflow_list')?.presentCall?.({})).toEqual({
        card: 'generic',
        title: 'List devflow cards',
        kind: 'read',
      })
      expect(ctx.tools.get('devflow_list')?.presentCall?.({ stage: 'designing' })).toEqual({
        card: 'generic',
        title: 'List devflow cards at designing',
        kind: 'read',
      })
      expect(ctx.tools.get('devflow_show')?.presentCall?.({ id: '0042-retry-backoff' })).toEqual({
        card: 'generic',
        title: 'Show devflow card 0042-retry-backoff',
        kind: 'read',
        rawInput: '0042-retry-backoff',
      })
    } finally {
      await rm(devflowRoot, { recursive: true, force: true })
    }
  }, 30_000)

  it('surfaces a fail-loud journal as a tool error naming file and line', async () => {
    const devflowRoot = await mkdtemp(join(tmpdir(), 'dsh-devflow-data-'))
    try {
      await writeCard(
        devflowRoot,
        '0001-broken',
        '---\ntitle: Broken journal\n---\nbody\n',
        '{"rev":1,"at":"t1","type":"created","by":{"kind":"human"}}\n{"rev":2,"at":"t2","type":"renamed"}\n',
      )
      const ctx = await boot(`    root: ${JSON.stringify(devflowRoot)}`)
      const show = await execute(ctx, 'devflow_show', { id: '0001-broken' })
      expect(show.isError).toBe(true)
      expect(show.text).toContain('journal.jsonl:2')
      expect(show.text).toContain('"type" must be created, transition, or artifact')
    } finally {
      await rm(devflowRoot, { recursive: true, force: true })
    }
  }, 30_000)

  it('fails loading when the provider root is not a string', async () => {
    await expect(boot('    root: 7')).rejects.toThrow(/root/)
  }, 30_000)
})
