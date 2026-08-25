/**
 * Service Definition of the `ctx.devflow` capability seam: file-backed task
 * cards whose stage moves through a fixed pipeline. This package owns the card
 * vocabulary and the journal decode/replay used by every consumer. Storage
 * mechanics belong to a provider such as `@deepseek-ai/dsh-devflow-filesystem`;
 * model-facing tools belong to `@deepseek-ai/dsh-tool-devflow`.
 * @module @deepseek-ai/dsh-devflow
 */

import { Context, Service } from '@deepseek-ai/cordis'
import type { CardFilter, DevCard, DevflowCardId } from './types.ts'

export type * from './types.ts'
export { DEV_STAGES, DevflowCardId, isCardLocation, isDevStage } from './stages.ts'
export { decodeJournalEntry, foldJournal } from './journal.ts'
export type { JournalFoldState } from './journal.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    devflow: DevflowStore
  }
}

/**
 * Abstract task-card store registered as `ctx.devflow` (one implementation per
 * context; loading a second throws, cordis' standard duplicate-service
 * behavior). Subclass, implement the abstract methods, and load the subclass
 * as a plugin.
 *
 * Implementations must honor these read-side semantics:
 * - Current state comes from journal replay ({@link foldJournal}); the card
 *   file's frontmatter is a projection. On disagreement the journal wins and
 *   the drift is warned, never silently adopted.
 * - A structurally invalid journal fails the read loudly, naming the file and
 *   line; a card is never silently skipped.
 */
export abstract class DevflowStore extends Service {
  constructor(ctx: Context) {
    super(ctx, 'devflow')
  }

  /**
   * List the cards in the active set.
   * @param filter - optional narrowing; omitted lists every card.
   * @returns cards ordered by id.
   */
  abstract list(filter?: CardFilter): Promise<DevCard[]>

  /**
   * Read one card.
   * @param id - the card id (its directory name).
   * @returns the card with journal-derived current state.
   */
  abstract read(id: DevflowCardId): Promise<DevCard>
}

export default DevflowStore
