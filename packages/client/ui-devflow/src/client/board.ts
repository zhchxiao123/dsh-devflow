/**
 * Board source: the last Remote-fetched card list as one bare observable
 * snapshot, shared by the pill and the open panel so a refresh never tears
 * the two apart. The plugin body owns the writes; components receive the
 * renderer-bound selector hook.
 */
import { createSnapshotStore } from '@deepseek-ai/dsh-client-runtime/client'
import type { SnapshotStore } from '@deepseek-ai/dsh-client-runtime/client'
import type { DevCard } from '@deepseek-ai/dsh-devflow/client'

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
