// The devflow event-stream invariant: per card, stage-changed revisions
// strictly increase and every notification reports an actual move. Manual
// service topology (invariant registry + companion), per testing policy.
import { describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { DevflowCardId } from '@deepseek-ai/dsh-devflow'
import type { CardLocation, DevCard } from '@deepseek-ai/dsh-devflow'
import * as DevflowInvariantCompanion from '@deepseek-ai/dsh-devflow/invariant'
import InvariantRegistry, { InvariantError } from '@deepseek-ai/dsh-invariants'

function card(id: string, stage: CardLocation, stageRevision: number): DevCard {
  return {
    id: DevflowCardId(id),
    title: 'card',
    stage,
    stageRevision,
    body: '',
    path: `tasks/${id}/card.md`,
    artifacts: [],
  }
}

async function setup(): Promise<Context> {
  const ctx = new Context()
  await ctx.plugin(InvariantRegistry, { enabled: true })
  await ctx.plugin(DevflowInvariantCompanion)
  return ctx
}

describe('devflow stage-changed invariants', () => {
  it('accepts strictly increasing revisions that report real moves', async () => {
    const ctx = await setup()
    expect(() => {
      ctx.emit('devflow/stage-changed', card('0001-a', 'designing', 2), 'draft')
      ctx.emit('devflow/stage-changed', card('0001-a', 'ready', 3), 'designing')
      ctx.emit('devflow/stage-changed', card('0002-b', 'designing', 2), 'draft')
    }).not.toThrow()
  })

  it('rejects a notification that reports no move', async () => {
    const ctx = await setup()
    expect(() => {
      ctx.emit('devflow/stage-changed', card('0001-a', 'draft', 2), 'draft')
    }).toThrow(expect.objectContaining<Partial<InvariantError>>({
      code: 'INVARIANT',
      packageName: '@deepseek-ai/dsh-devflow',
    }))
  })

  it('rejects a non-increasing revision for the same card', async () => {
    const ctx = await setup()
    ctx.emit('devflow/stage-changed', card('0001-a', 'designing', 3), 'draft')
    expect(() => {
      ctx.emit('devflow/stage-changed', card('0001-a', 'ready', 3), 'designing')
    }).toThrow(/revisions must strictly increase/)
  })
})
