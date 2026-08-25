/**
 * Command gate policies on the `devflow/transition` waterfall: configured
 * edges run their gate commands through `ctx.shell` before the journal
 * commits, and a failing command vetoes the move with a bounded output
 * summary. Gate commands live entirely in deployment configuration (global
 * per-edge lists plus per-card overrides keyed by card id), never in the
 * card's writable files, so a developing agent cannot rewrite its own gates.
 * @module @deepseek-ai/dsh-devflow-gates
 */

import type { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import { isCardLocation } from '@deepseek-ai/dsh-devflow'
import type { TransitionAttempt, TransitionDecision } from '@deepseek-ai/dsh-devflow'
import type { ShellRunResult } from '@deepseek-ai/dsh-shell'

export const name = 'devflow-gates'
export const inject = ['shell']

/** Gate configuration; edge keys use the `from->to` form, e.g. `developing->reviewing`. */
export interface Config {
  /** Global gate commands per edge; every command must exit 0 for the move to proceed. */
  edges?: Record<string, string[]>
  /** Per-card overrides: card id → edge → commands, replacing the global list for that edge. */
  cards?: Record<string, Record<string, string[]>>
  /** Character cap for the failure-output summary carried in a veto reason. */
  maxFailureOutputChars?: number
}

/** Schemastery validator supplying the gate defaults. */
export const Config: z<Config> = z.object({
  edges: z.dict(z.array(z.string())).default({}),
  cards: z.dict(z.dict(z.array(z.string()))).default({}),
  maxFailureOutputChars: z.number().default(2000),
})

function assertEdgeKey(key: string, owner: string): void {
  const parts = key.split('->')
  if (parts.length !== 2 || !isCardLocation(parts[0]) || !isCardLocation(parts[1])) {
    throw new Error(`devflow-gates: ${owner} names invalid edge "${key}"; use "<from>-><to>" with stage names or "blocked"`)
  }
}

/**
 * Register the command-gate listener on the transition waterfall.
 * @param ctx - registrant context carrying the shell executor.
 * @param config - deployment gate definitions; an invalid edge key fails the load.
 */
export function apply(ctx: Context, config: Config): void {
  const edges = config.edges ?? {}
  const cards = config.cards ?? {}
  const maxOutput = config.maxFailureOutputChars ?? 2000
  if (!Number.isInteger(maxOutput) || maxOutput < 1) {
    throw new Error('devflow-gates: maxFailureOutputChars must be a positive integer')
  }
  for (const key of Object.keys(edges)) assertEdgeKey(key, 'edges')
  for (const [cardId, overrides] of Object.entries(cards)) {
    for (const key of Object.keys(overrides)) assertEdgeKey(key, `cards["${cardId}"]`)
  }

  ctx.on('devflow/transition', async (attempt: TransitionAttempt, next: () => Promise<TransitionDecision>): Promise<TransitionDecision> => {
    const edge = `${attempt.from}->${attempt.to}`
    const commands = cards[attempt.id]?.[edge] ?? edges[edge] ?? []
    for (const command of commands) {
      const result = await ctx.shell.run(ctx.shell.resolve({ command }))
      if (result.exitCode !== 0) {
        return {
          allowed: false,
          reason: `gate command failed: ${command} (${describeExit(result)}): ${failureSummary(result, maxOutput)}`,
        }
      }
    }
    return await next()
  })
}

function describeExit(result: ShellRunResult): string {
  return result.exitCode === null ? 'killed' : `exit ${result.exitCode}`
}

function failureSummary(result: ShellRunResult, maxChars: number): string {
  const text = [result.stderr.text.trim(), result.stdout.text.trim()].filter(part => part.length > 0).join('\n')
  if (text.length === 0) return 'no output'
  if (text.length <= maxChars) return text
  return `${text.slice(0, maxChars)}… (truncated)`
}
