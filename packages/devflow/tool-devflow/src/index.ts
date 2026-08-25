/**
 * Model-facing devflow read tools: `devflow_list` surveys the task board and
 * `devflow_show` reads one card. Both are thin Consumers over `ctx.devflow`;
 * state derivation and failure semantics live behind the seam. Named exports
 * preserve loader injection metadata.
 * @module @deepseek-ai/dsh-tool-devflow
 */

import type { Context } from '@deepseek-ai/cordis'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { DEV_STAGES, DevflowCardId } from '@deepseek-ai/dsh-devflow'
import type { CardFilter, CardLocation, DevCard } from '@deepseek-ai/dsh-devflow'

export const name = 'tool-devflow'
export const inject = ['tools', 'devflow']

/** Card locations offered in the model-facing stage filter. */
const LOCATIONS = [...DEV_STAGES, 'blocked'] as const

const CARD_SUMMARY_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    id: { type: 'string', required: true },
    title: { type: 'string', required: true },
    stage: { type: 'string', required: true, enum: [...LOCATIONS] },
    stageRevision: { type: 'integer', required: true },
  },
} as const

function summarize(card: DevCard): { id: string; title: string; stage: CardLocation; stageRevision: number } {
  return { id: card.id, title: card.title, stage: card.stage, stageRevision: card.stageRevision }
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
    async execute(args) {
      const filter: CardFilter | undefined = args.stage === undefined ? undefined : { stage: args.stage }
      const cards = await ctx.devflow.list(filter)
      return { cards: cards.map(summarize) }
    },
    presentCall: args => ({
      card: 'generic',
      title: args.stage === undefined ? 'List devflow cards' : `List devflow cards at ${args.stage}`,
      kind: 'read',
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
          id: { type: 'string', required: true },
          title: { type: 'string', required: true },
          stage: { type: 'string', required: true, enum: [...LOCATIONS] },
          stageRevision: { type: 'integer', required: true },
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
    async execute(args) {
      const card = await ctx.devflow.read(DevflowCardId(args.id))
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
}
