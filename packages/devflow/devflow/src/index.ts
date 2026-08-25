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
  ClaimOptions,
  ClaimResult,
  CreateRequest,
  CreateResult,
  CreateSpec,
  DevActor,
  DevCard,
  DevflowCardId,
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
   * List the cards in the active set of one root.
   * @param filter - optional narrowing; omitted lists every card.
   * @param root - devflow root to list; omitted uses the implementation's default root.
   * @returns cards ordered by id.
   */
  abstract list(filter?: CardFilter, root?: string): Promise<DevCard[]>

  /**
   * Read one card.
   * @param id - the card id (its directory name).
   * @param root - devflow root holding the card; omitted uses the implementation's default root.
   * @returns the card with journal-derived current state.
   */
  abstract read(id: DevflowCardId, root?: string): Promise<DevCard>

  /**
   * Apply implementation-owned defaults to a creation request: the slug when
   * omitted, the devflow root when omitted, and the creation timestamp.
   * @param request - the caller's request.
   * @returns the fully specified spec to hand to {@link create}.
   */
  abstract resolveCreate(request: CreateRequest): CreateSpec

  /**
   * Create one card in the active set: sequence-number allocation, the
   * exclusive card-directory creation, the journal's first `created` entry
   * (the only commit point), the projection write, then `devflow/card-created`.
   * Sequence numbers continue past archived cards, so an id is never reissued.
   * @param spec - a resolved spec from {@link resolveCreate}, never a raw request.
   * @returns the outcome; domain rejections resolve with `ok: false`.
   */
  abstract create(spec: CreateSpec): Promise<CreateResult>

  /**
   * Apply implementation-owned defaults to a transition request: the devflow
   * root when omitted and the commit timestamp.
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
   * @param options - staleness takeover policy and root; omitted never takes
   *   over and uses the implementation's default root.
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
   * Move every `done` card of one root out of the active set into that root's
   * archive, keyed by the month of its last journal entry. Archived cards
   * leave {@link list} but keep their complete journal.
   * @param root - devflow root to archive; omitted uses the implementation's default root.
   * @returns the archived card ids, in id order.
   */
  abstract archiveDone(root?: string): Promise<DevflowCardId[]>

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
