/**
 * Board source: the last Remote-fetched card list as one bare observable
 * snapshot, shared by the pill and the open panel so a refresh never tears
 * the two apart. The plugin body owns the writes; components receive the
 * renderer-bound selector hook.
 */
import { createSnapshotStore } from '@deepseek-ai/dsh-client-runtime/client'
import type { SnapshotStore } from '@deepseek-ai/dsh-client-runtime/client'
import type { ClaimHolder, DevCard, DevflowCardId, DevflowJournalEntry } from '@deepseek-ai/dsh-devflow/client'

/** One board snapshot; `cards` is `undefined` before the first successful fetch or after a failed one. */
export interface DevflowBoardSnapshot {
  cards: DevCard[] | undefined
}

/**
 * Create the board's observable source.
 * @returns the snapshot source the plugin writes and the hooks compartment publishes.
 */
export function createBoardSource(): SnapshotStore<DevflowBoardSnapshot> {
  return createSnapshotStore<DevflowBoardSnapshot>({ cards: undefined })
}

/** The board source handed to the hooks compartment. */
export type DevflowBoardSource = SnapshotStore<DevflowBoardSnapshot>

/**
 * One detail snapshot: closed while `id` is `undefined`, loading while only
 * `id` is set, loaded once `card` arrived. A failed fetch closes back to the
 * list instead of holding a stale card.
 */
export interface DevflowDetailSnapshot {
  id: DevflowCardId | undefined
  card: DevCard | undefined
  /** Decoded journal entries, oldest first; `undefined` until the detail loaded. */
  entries: readonly DevflowJournalEntry[] | undefined
  /** Current lease holder; `undefined` while unclaimed or unloaded. */
  holder: ClaimHolder | undefined
  /**
   * Timeline agent-session ids that were present in the client session list
   * when the detail loaded — the clickable backlinks; a vanished session
   * renders as plain text.
   */
  openableSessions: readonly string[]
}

/** The closed detail state. */
export const CLOSED_DETAIL: DevflowDetailSnapshot = {
  id: undefined, card: undefined, entries: undefined, holder: undefined, openableSessions: [],
}

/**
 * Create the detail's observable source.
 * @returns the snapshot source the plugin writes and the hooks compartment publishes.
 */
export function createDetailSource(): SnapshotStore<DevflowDetailSnapshot> {
  return createSnapshotStore<DevflowDetailSnapshot>(CLOSED_DETAIL)
}

/** The detail source handed to the hooks compartment. */
export type DevflowDetailSource = SnapshotStore<DevflowDetailSnapshot>
