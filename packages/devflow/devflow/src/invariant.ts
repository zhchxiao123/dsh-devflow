/** Package-owned devflow event-stream invariants. @module @deepseek-ai/dsh-devflow/invariant */

import type { Context } from '@deepseek-ai/cordis'
import type { InvariantFailure, InvariantInstaller } from '@deepseek-ai/dsh-invariants'
import type { CardLocation, DevCard } from './types.ts'

const PACKAGE_NAME = '@deepseek-ai/dsh-devflow'

/** Cordis companion plugin name. */
export const name = 'devflow-invariant'
/** Service required before the companion can reserve package ownership. */
export const inject = ['invariants']

/**
 * Validate the `devflow/stage-changed` stream: per card, revisions strictly
 * increase and every notification reports an actual move.
 */
const install: InvariantInstaller = (ctx: Context, fail: InvariantFailure) => {
  const lastRevision = new Map<string, number>()
  ctx.on('devflow/stage-changed', (card: DevCard, from: CardLocation) => {
    if (card.stage === from) {
      fail(`devflow/stage-changed for card ${card.id} reports no move (still at "${from}")`)
    }
    const previous = lastRevision.get(card.id)
    if (previous !== undefined && card.stageRevision <= previous) {
      fail(`devflow/stage-changed for card ${card.id} carries rev ${card.stageRevision} after rev ${previous}; revisions must strictly increase`)
    }
    lastRevision.set(card.id, card.stageRevision)
  }, { global: true })
}

/**
 * Register this package's invariant companion.
 * @param ctx - Cordis context carrying the invariant service.
 * @returns the installed registration's disposer after setup succeeds.
 */
export const apply = (ctx: Context): Promise<() => void> =>
  Promise.resolve(ctx.invariants.register(PACKAGE_NAME, install))
