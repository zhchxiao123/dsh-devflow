/**
 * Service Definition of the `ctx.devflow` capability seam: file-backed task
 * cards whose stage moves through a fixed pipeline. This package owns the card
 * vocabulary and the journal decode/replay used by every consumer. Storage
 * mechanics belong to a provider such as `@deepseek-ai/dsh-devflow-filesystem`;
 * model-facing tools belong to `@deepseek-ai/dsh-tool-devflow`.
 * @module @deepseek-ai/dsh-devflow
 */

import { Context } from '@deepseek-ai/cordis'
import { Remote, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import type {
  ArtifactRequest,
  ArtifactResult,
  CardFilter,
  CardLocation,
  ClaimOptions,
  ClaimResult,
  DevActor,
  DevCard,
  DevflowCardId,
  TransitionAttempt,
  TransitionDecision,
  TransitionRequest,
  TransitionResult,
  TransitionSpec,
} from './types.ts'

export type * from './types.ts'
export { DEV_STAGES, DevflowCardId, isCardLocation, isDevStage, isLegalTransition, isReworkEdge } from './stages.ts'
export { decodeJournalEntry, foldJournal } from './journal.ts'
export type { JournalFoldState } from './journal.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    devflow: DevflowStore
  }

  interface Events {
    /**
     * Single-decision transition pipeline. The store dispatches this after the
     * revision and edge checks and before the journal commit; a policy
     * listener that owns the decision returns `{ allowed: false, reason }`
     * without calling `next()`, while an observing listener must delegate.
     * @param attempt - the resolved transition about to commit, including its departure location.
     * @param next - delegate to the remaining listeners, finally `{ allowed: true }`.
     * @mode waterfall
     */
    'devflow/transition'(attempt: TransitionAttempt, next: () => Promise<TransitionDecision>): Promise<TransitionDecision>
    /**
     * A card settled at a new location after a committed transition.
     * @mode emit
     * @param card - the card after the move, `stageRevision` already advanced.
     * @param from - the location the card departed.
     */
    'devflow/stage-changed'(card: DevCard, from: CardLocation): void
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
export abstract class DevflowStore extends TypertRemoteService {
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

  /**
   * Apply implementation-owned defaults to a transition request.
   * @param request - the caller's request.
   * @returns the fully specified spec to hand to {@link transition}.
   */
  abstract resolve(request: TransitionRequest): TransitionSpec

  /**
   * Commit one stage move: revision check, edge check, the
   * `devflow/transition` waterfall, the journal append (the only commit
   * point), the projection rewrite, then `devflow/stage-changed`. State and
   * notifications publish only after the journal committed.
   * @param spec - a resolved spec from {@link resolve}, never a raw request.
   * @returns the outcome; domain rejections resolve with `ok: false`.
   */
  abstract transition(spec: TransitionSpec): Promise<TransitionResult>

  /**
   * Take the card's exclusive lease.
   * @param id - the card to claim.
   * @param owner - the prospective holder, recorded in the lease.
   * @param options - staleness takeover policy; omitted never takes over.
   * @returns the live handle, or the current holder when the lease is taken.
   */
  abstract claim(id: DevflowCardId, owner: DevActor, options?: ClaimOptions): Promise<ClaimResult>

  /**
   * Register a stage deliverable in the card's journal against its current
   * stage. A blocked card cannot register artifacts, and the revision check
   * mirrors {@link transition}.
   * @param request - card, artifact path, expected revision, and actor.
   * @returns the outcome; domain rejections resolve with `ok: false`.
   */
  abstract attachArtifact(request: ArtifactRequest): Promise<ArtifactResult>

  /**
   * Remote face of {@link list}; the decorator cannot mark the abstract
   * member, so this concrete adapter carries the identical contract.
   * @param filter - optional narrowing; omitted lists every card.
   * @returns cards ordered by id.
   */
  @Remote('list')
  remoteExportList(filter?: CardFilter): Promise<DevCard[]> {
    return this.list(filter)
  }

  /**
   * Remote face of {@link read}; the decorator cannot mark the abstract
   * member, so this concrete adapter carries the identical contract.
   * @param id - the card id (its directory name).
   * @returns the card with journal-derived current state.
   */
  @Remote('read')
  remoteExportRead(id: DevflowCardId): Promise<DevCard> {
    return this.read(id)
  }
}

export default DevflowStore
