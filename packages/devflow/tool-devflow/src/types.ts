/**
 * Browser-safe durable devflow-transition record written by the model-facing
 * devflow tools into the calling agent's Session. The `.devflow` journal
 * remains the authoritative card history; this event is the session-side trace
 * of the agent-initiated move.
 * @module @deepseek-ai/dsh-tool-devflow/types
 */

import type { CardLocation, DevflowCardId } from '@deepseek-ai/dsh-devflow/types'

/** One committed agent-initiated stage move. */
export interface DevflowTransitionData {
  readonly id: DevflowCardId
  readonly from: CardLocation
  readonly to: CardLocation
  /** The card's `stageRevision` after the committed move. */
  readonly revision: number
  readonly reason?: string
}

/** One committed agent-initiated card creation. */
export interface DevflowCreatedData {
  readonly id: DevflowCardId
  readonly title: string
}

declare module '@deepseek-ai/dsh-session/types' {
  interface SessionEventMap {
    /**
     * Records one committed agent-initiated devflow stage move.
     * @param data - card identity, the move, and the post-move revision.
     */
    'devflow/transition': DevflowTransitionData
    /**
     * Records one committed agent-initiated devflow card creation.
     * @param data - the created card's identity and title.
     */
    'devflow/created': DevflowCreatedData
  }
}
