/**
 * Model-facing devflow tools: `devflow_list` surveys the task board,
 * `devflow_show` reads one card, `devflow_create` turns a chat-agreed
 * requirement into a new draft card, `devflow_take` claims a ready card into
 * development, and `devflow_transition` commits one stage move. All are thin
 * Consumers over `ctx.devflow`; state derivation, edge legality, and rejection
 * semantics live behind the seam, and every committed agent-initiated creation
 * and move is also recorded in the calling agent's Session. Named exports
 * preserve loader injection metadata.
 * @module @deepseek-ai/dsh-tool-devflow
 */

import { join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import { defineTool } from '@deepseek-ai/dsh-tools'
import type { ToolRunContext } from '@deepseek-ai/dsh-tools'
import { DEV_STAGES, DevflowCardId } from '@deepseek-ai/dsh-devflow'
import type { CardFilter, CardLocation, DevActor, DevCard, TransitionResult } from '@deepseek-ai/dsh-devflow'
// The `devflow/transition` SessionEventMap declaration lives in src/types.ts
// (its one home); this re-export projects the type face onto the package root
// AND keeps the module edge in the emitted index.d.ts, so aggregate programs
// consuming the declarations still receive the SessionEventMap merge.
export type * from './types.ts'

export const name = 'tool-devflow'
export const inject = ['tools', 'devflow']

/** Card locations offered in the model-facing stage filter. */
const LOCATIONS = [...DEV_STAGES, 'blocked'] as const

/** Summary fields shared by the list rows and the show result. */
const CARD_SUMMARY_PROPERTIES = {
  id: { type: 'string', required: true },
  title: { type: 'string', required: true },
  stage: { type: 'string', required: true, enum: [...LOCATIONS] },
  stageRevision: { type: 'integer', required: true },
} as const

const CARD_SUMMARY_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: CARD_SUMMARY_PROPERTIES,
} as const

function summarize(card: DevCard): { id: string; title: string; stage: CardLocation; stageRevision: number } {
  return { id: card.id, title: card.title, stage: card.stage, stageRevision: card.stageRevision }
}

/**
 * The acting agent; a non-agent caller has no owning session to attribute a
 * move to and is rejected.
 * @param exec - the tool execution context.
 * @returns the executing agent.
 */
function requireAgent(exec: ToolRunContext): NonNullable<ToolRunContext['agent']> {
  if (!exec.agent) {
    throw new Error('devflow mutations require an owning agent session')
  }
  return exec.agent
}

/**
 * The caller's devflow root: `<session cwd>/.devflow` for an agent whose
 * session carries a working directory. A caller without one derives no root,
 * so the store's configured default applies.
 * @param exec - the tool execution context.
 * @returns the derived root, or `undefined` when none derives.
 */
function callerRoot(exec: ToolRunContext): string | undefined {
  const cwd = exec.agent?.session.header.cwd
  return cwd === undefined ? undefined : join(cwd, '.devflow')
}

/**
 * Record a committed move in the calling agent's Session and shape the tool value.
 * @param agent - the agent whose session receives the durable record.
 * @param result - a successful transition result.
 * @param reason - the move rationale forwarded to the durable record.
 * @returns the canonical tool value.
 */
function recordCommitted(
  agent: NonNullable<ToolRunContext['agent']>,
  result: Extract<TransitionResult, { ok: true }>,
  reason: string | undefined,
): { id: string; from: CardLocation; to: CardLocation; stageRevision: number } {
  agent.session.append('devflow/transition', {
    id: result.card.id,
    from: result.from,
    to: result.card.stage,
    revision: result.card.stageRevision,
    ...reason !== undefined ? { reason } : {},
  })
  return { id: result.card.id, from: result.from, to: result.card.stage, stageRevision: result.card.stageRevision }
}

/**
 * Register the devflow read tools on `ctx.tools`.
 * @param ctx - registrant context carrying the tool registry and the devflow store.
 */
export function apply(ctx: Context): void {
  ctx.tools.register(defineTool({
    name: 'devflow_list',
    description:
      'List the devflow task cards of this workspace with their current stage. '
      + 'Each card is one unit of development work moving through '
      + 'draft, designing, ready, developing, reviewing, testing, done; '
      + '`blocked` marks a card waiting on something external. '
      + 'Use `stage` to list only the cards at one location.',
    parameters: {
      stage: {
        type: 'string',
        enum: [...LOCATIONS],
        description: 'Only list cards currently at this stage (or `blocked`).',
      },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          cards: { type: 'array', required: true, items: CARD_SUMMARY_SCHEMA },
        },
      },
      render: (_args, value) => [{
        type: 'text',
        text: value.cards.length === 0
          ? 'No devflow cards.'
          : value.cards.map(card => `${card.id} [${card.stage}] ${card.title}`).join('\n'),
      }],
    },
    async execute(args, exec) {
      const filter: CardFilter | undefined = args.stage === undefined ? undefined : { stage: args.stage }
      const cards = await ctx.devflow.list(filter, callerRoot(exec))
      return { cards: cards.map(summarize) }
    },
    presentCall: args => ({
      card: 'generic',
      title: args.stage === undefined ? 'List devflow cards' : `List devflow cards at ${args.stage}`,
      kind: 'read',
    }),
  }))

  ctx.tools.register(defineTool({
    name: 'devflow_create',
    description:
      'Create a new devflow task card from the current discussion. Give it a concise title '
      + 'and a Markdown body carrying the requirement and its acceptance criteria; the card '
      + 'starts at draft with a fresh sequence number. Use this when the user asks to turn '
      + 'an agreed plan or requirement into a tracked task.',
    parameters: {
      title: { type: 'string', required: true, description: 'Human title of the card.' },
      body: {
        type: 'string',
        required: true,
        description: 'Markdown body: the requirement and its acceptance criteria.',
      },
      slug: {
        type: 'string',
        description: 'Directory-name slug (lowercase letters, digits, dashes); omitted derives one from the title.',
      },
    },
    output: {
      schema: CARD_SUMMARY_SCHEMA,
      render: (_args, value) => [{
        type: 'text',
        text: `Created card ${value.id} [${value.stage}] ${value.title}.`,
      }],
    },
    async execute(args, exec) {
      const agent = requireAgent(exec)
      const root = callerRoot(exec)
      const result = await ctx.devflow.create(ctx.devflow.resolveCreate({
        title: args.title,
        body: args.body,
        ...args.slug !== undefined ? { slug: args.slug } : {},
        by: { kind: 'agent', session: agent.session.id },
        ...root !== undefined ? { root } : {},
      }))
      if (!result.ok) throw new Error(result.message)
      agent.session.append('devflow/created', { id: result.card.id, title: result.card.title })
      return summarize(result.card)
    },
    presentCall: args => ({
      card: 'generic',
      title: `Create devflow card: ${args.title}`,
      kind: 'edit',
      rawInput: { title: args.title, ...args.slug !== undefined ? { slug: args.slug } : {} },
    }),
  }))

  ctx.tools.register(defineTool({
    name: 'devflow_show',
    description:
      'Read one devflow task card: its title, current stage, stage revision, '
      + 'registered artifacts, and full Markdown body (requirements and acceptance criteria).',
    parameters: {
      id: {
        type: 'string',
        required: true,
        description: 'The card id, as listed by devflow_list.',
      },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          ...CARD_SUMMARY_PROPERTIES,
          blockedFrom: { type: 'string', enum: [...DEV_STAGES] },
          path: { type: 'string', required: true },
          artifacts: { type: 'array', required: true, items: { type: 'string' } },
          body: { type: 'string', required: true },
        },
      },
      render: (_args, value) => [{
        type: 'text',
        text: `${value.id} [${value.stage}] ${value.title} (rev ${value.stageRevision})\n\n${value.body}`,
      }],
    },
    async execute(args, exec) {
      const card = await ctx.devflow.read(DevflowCardId(args.id), callerRoot(exec))
      return {
        id: card.id,
        title: card.title,
        stage: card.stage,
        stageRevision: card.stageRevision,
        ...card.blockedFrom !== undefined ? { blockedFrom: card.blockedFrom } : {},
        path: card.path,
        artifacts: card.artifacts,
        body: card.body,
      }
    },
    presentCall: args => ({
      card: 'generic',
      title: `Show devflow card ${args.id}`,
      kind: 'read',
      rawInput: args.id,
    }),
  }))

  const TRANSITION_OUTPUT = {
    type: 'object',
    additionalProperties: false,
    properties: {
      id: { type: 'string', required: true },
      from: { type: 'string', required: true, enum: [...LOCATIONS] },
      to: { type: 'string', required: true, enum: [...LOCATIONS] },
      stageRevision: { type: 'integer', required: true },
    },
  } as const

  const renderMove = (value: { id: string; from: string; to: string; stageRevision: number }): { type: 'text'; text: string }[] => [{
    type: 'text',
    text: `Card ${value.id} moved ${value.from} -> ${value.to} (rev ${value.stageRevision}).`,
  }]

  ctx.tools.register(defineTool({
    name: 'devflow_transition',
    description:
      'Move one devflow task card to a new stage. Pass the `stageRevision` you last observed '
      + '(from devflow_list or devflow_show): the move is rejected if the card changed since. '
      + 'Rejections name the cause — a stale revision, an illegal edge, or a policy veto — '
      + 'and are not retried automatically. Provide `reason` when reworking a card backwards.',
    parameters: {
      id: { type: 'string', required: true, description: 'The card id, as listed by devflow_list.' },
      to: {
        type: 'string',
        required: true,
        enum: [...LOCATIONS],
        description: 'Target stage; must be a legal edge from the card\'s current stage.',
      },
      expectedRevision: {
        type: 'integer',
        required: true,
        description: 'The stageRevision you last observed for this card.',
      },
      reason: { type: 'string', description: 'Why the card moves; recorded in the card history.' },
    },
    output: { schema: TRANSITION_OUTPUT, render: (_args, value) => renderMove(value) },
    async execute(args, exec) {
      const agent = requireAgent(exec)
      const root = callerRoot(exec)
      const by: DevActor = { kind: 'agent', session: agent.session.id }
      const result = await ctx.devflow.transition(ctx.devflow.resolve({
        id: DevflowCardId(args.id),
        to: args.to,
        expectedRevision: args.expectedRevision,
        by,
        ...args.reason !== undefined ? { reason: args.reason } : {},
        ...root !== undefined ? { root } : {},
      }))
      if (!result.ok) throw new Error(result.message)
      return recordCommitted(agent, result, args.reason)
    },
    presentCall: args => ({
      card: 'generic',
      title: `Move devflow card ${args.id} to ${args.to}`,
      kind: 'edit',
      rawInput: { id: args.id, to: args.to, expectedRevision: args.expectedRevision },
    }),
  }))

  ctx.tools.register(defineTool({
    name: 'devflow_take',
    description:
      'Claim a ready devflow task card and start developing it: takes the card\'s exclusive '
      + 'lease, then moves it ready -> developing. Fails without side effects if the card is '
      + 'already claimed, is not at ready, or changed since the `stageRevision` you observed.',
    parameters: {
      id: { type: 'string', required: true, description: 'The card id, as listed by devflow_list.' },
      expectedRevision: {
        type: 'integer',
        required: true,
        description: 'The stageRevision you last observed for this card.',
      },
    },
    output: { schema: TRANSITION_OUTPUT, render: (_args, value) => renderMove(value) },
    async execute(args, exec) {
      const agent = requireAgent(exec)
      const root = callerRoot(exec)
      const by: DevActor = { kind: 'agent', session: agent.session.id }
      const id = DevflowCardId(args.id)
      const claim = await ctx.devflow.claim(id, by, root === undefined ? undefined : { root })
      if (!claim.ok) throw new Error(claim.message)
      const result = await ctx.devflow.transition(ctx.devflow.resolve({
        id,
        to: 'developing',
        expectedRevision: args.expectedRevision,
        by,
        ...root !== undefined ? { root } : {},
      }))
      if (!result.ok) {
        // The failed take must leave no side effects; the lease is released
        // before the rejection reaches the model.
        await claim.handle.release()
        throw new Error(result.message)
      }
      return recordCommitted(agent, result, undefined)
    },
    presentCall: args => ({
      card: 'generic',
      title: `Take devflow card ${args.id}`,
      kind: 'edit',
      rawInput: { id: args.id, expectedRevision: args.expectedRevision },
    }),
  }))

  ctx.tools.register(defineTool({
    name: 'devflow_attach_artifact',
    description:
      'Register a stage deliverable on a devflow task card (e.g. artifacts/design.md) against '
      + 'its current stage. Write the file first; this records its path in the card history. '
      + 'Pass the `stageRevision` you last observed; rejected if the card changed since, '
      + 'or if the card is blocked or done.',
    parameters: {
      id: { type: 'string', required: true, description: 'The card id, as listed by devflow_list.' },
      path: {
        type: 'string',
        required: true,
        description: 'Artifact path relative to the card directory, e.g. artifacts/design.md.',
      },
      expectedRevision: {
        type: 'integer',
        required: true,
        description: 'The stageRevision you last observed for this card.',
      },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          id: { type: 'string', required: true },
          path: { type: 'string', required: true },
          stage: { type: 'string', required: true, enum: [...LOCATIONS] },
          stageRevision: { type: 'integer', required: true },
        },
      },
      render: (_args, value) => [{
        type: 'text',
        text: `Registered ${value.path} on card ${value.id} at ${value.stage} (rev ${value.stageRevision}).`,
      }],
    },
    async execute(args, exec) {
      const agent = requireAgent(exec)
      const root = callerRoot(exec)
      const result = await ctx.devflow.attachArtifact({
        id: DevflowCardId(args.id),
        path: args.path,
        expectedRevision: args.expectedRevision,
        by: { kind: 'agent', session: agent.session.id },
        ...root !== undefined ? { root } : {},
      })
      if (!result.ok) throw new Error(result.message)
      return {
        id: result.card.id,
        path: args.path,
        stage: result.card.stage,
        stageRevision: result.card.stageRevision,
      }
    },
    presentCall: args => ({
      card: 'generic',
      title: `Register artifact ${args.path} on ${args.id}`,
      kind: 'edit',
      rawInput: { id: args.id, path: args.path },
    }),
  }))
}
