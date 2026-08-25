/**
 * Human-facing `/devflow` intervention command over the task-card seam: the
 * deterministic plane for board views, stage moves, blocked recovery, lease
 * takeover, and archiving — no model turn, journal actor `command devflow`.
 * Moves go through the ordinary transition executor, so gates still decide;
 * only the lease takeover forces (any heartbeat counts as stale).
 * @module @deepseek-ai/dsh-command-devflow
 */

import { join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import type { CommandInvocation, CommandResult } from '@deepseek-ai/dsh-commands'
import { DevflowCardId, isCardLocation } from '@deepseek-ai/dsh-devflow'
import type { DevActor, DevCard } from '@deepseek-ai/dsh-devflow'

export const name = 'command-devflow'
export const inject = ['commands', 'devflow']

const USAGE = 'Usage: /devflow [show <id>|move <id> <stage> [reason]|takeover <id>|archive]'

/** The command plane's journal identity. */
const COMMAND_ACTOR: DevActor = { kind: 'command', name: 'devflow' }

type DevflowCommand =
  | { readonly kind: 'board' }
  | { readonly kind: 'show'; readonly id: string }
  | { readonly kind: 'move'; readonly id: string; readonly to: string; readonly reason?: string }
  | { readonly kind: 'takeover'; readonly id: string }
  | { readonly kind: 'archive' }
  | { readonly kind: 'invalid'; readonly problem: string }

/** Parse only the grammar owned by `/devflow`. */
function parseDevflowCommand(rawInput: string): DevflowCommand {
  const parts = rawInput.trim().split(/\s+/u).filter(part => part.length > 0)
  if (parts.length === 0) return { kind: 'board' }
  const [verb = '', ...rest] = parts
  const [first = '', second = ''] = rest
  switch (verb.toLowerCase()) {
    case 'show':
      return rest.length === 1 ? { kind: 'show', id: first } : { kind: 'invalid', problem: 'show takes exactly one card id' }
    case 'move': {
      if (rest.length < 2) return { kind: 'invalid', problem: 'move takes a card id and a target stage' }
      const reasonWords = rest.slice(2)
      return {
        kind: 'move',
        id: first,
        to: second,
        ...reasonWords.length > 0 ? { reason: reasonWords.join(' ') } : {},
      }
    }
    case 'takeover':
      return rest.length === 1 ? { kind: 'takeover', id: first } : { kind: 'invalid', problem: 'takeover takes exactly one card id' }
    case 'archive':
      return rest.length === 0 ? { kind: 'archive' } : { kind: 'invalid', problem: 'archive takes no arguments' }
    default:
      return { kind: 'invalid', problem: `unknown subcommand "${verb}"` }
  }
}

/** One board line: id, location, revision, title. */
function cardLine(card: DevCard): string {
  const blocked = card.blockedFrom === undefined ? '' : ` (from ${card.blockedFrom})`
  return `${card.id} [${card.stage}${blocked}] rev ${card.stageRevision} — ${card.title}`
}

/**
 * The invoking session's devflow root: `<session cwd>/.devflow` when the
 * session carries a working directory; without one the store's configured
 * default root applies.
 */
function invocationRoot(invocation: CommandInvocation): string | undefined {
  const cwd = invocation.agent.session.header.cwd
  return cwd === undefined ? undefined : join(cwd, '.devflow')
}

/** Execute one parsed intervention through the seam that owns enforcement. */
async function executeDevflowCommand(ctx: Context, invocation: CommandInvocation): Promise<CommandResult> {
  const command = parseDevflowCommand(invocation.rawInput)
  const root = invocationRoot(invocation)
  switch (command.kind) {
    case 'invalid':
      return { kind: 'error', text: `${command.problem}. ${USAGE}` }
    case 'board': {
      const cards = await ctx.devflow.list(undefined, root)
      if (cards.length === 0) return { kind: 'success', text: `No devflow cards.\n${USAGE}` }
      return { kind: 'success', text: cards.map(cardLine).join('\n') }
    }
    case 'show': {
      const card = await ctx.devflow.read(DevflowCardId(command.id), root)
      const artifacts = card.artifacts.length === 0 ? '' : `\nartifacts: ${card.artifacts.join(', ')}`
      return { kind: 'success', text: `${cardLine(card)}${artifacts}\n\n${card.body}` }
    }
    case 'move': {
      if (!isCardLocation(command.to)) {
        return { kind: 'error', text: `"${command.to}" is not a stage or "blocked". ${USAGE}` }
      }
      const card = await ctx.devflow.read(DevflowCardId(command.id), root)
      const result = await ctx.devflow.transition(ctx.devflow.resolve({
        id: card.id,
        to: command.to,
        expectedRevision: card.stageRevision,
        by: COMMAND_ACTOR,
        ...command.reason !== undefined ? { reason: command.reason } : {},
        ...root !== undefined ? { root } : {},
      }))
      if (!result.ok) return { kind: 'error', text: result.message }
      return { kind: 'success', text: `Card ${card.id} moved ${result.from} -> ${result.card.stage} (rev ${result.card.stageRevision}).` }
    }
    case 'takeover': {
      // Force: any heartbeat counts as stale, so the eviction is always
      // journaled and the stale holder's next revision-checked commit fails.
      const taken = await ctx.devflow.claim(DevflowCardId(command.id), COMMAND_ACTOR, {
        staleAfterMs: 0,
        ...root !== undefined ? { root } : {},
      })
      if (!taken.ok) return { kind: 'error', text: taken.message }
      await taken.handle.release()
      return { kind: 'success', text: `Lease on card ${command.id} taken over and released; the previous holder's next commit will be rejected by the revision check.` }
    }
    case 'archive': {
      const archived = await ctx.devflow.archiveDone(root)
      return archived.length === 0
        ? { kind: 'success', text: 'No done cards to archive.' }
        : { kind: 'success', text: `Archived ${archived.length} card(s): ${archived.join(', ')}.` }
    }
  }
}

/**
 * Register the `/devflow` command for every composed command adapter.
 * @param ctx - registrant context carrying the command registry and the devflow store.
 */
export function apply(ctx: Context): void {
  ctx.commands.register({
    name: 'devflow',
    description: 'inspect or intervene on the devflow task board',
    input: { hint: '[show <id>|move <id> <stage> [reason]|takeover <id>|archive]' },
    handler: async invocation => await executeDevflowCommand(ctx, invocation),
  })
}
