/**
 * Vocabulary types of the `ctx.devflow` capability seam: card identity, stages,
 * journal entries, and the read-side card value. Runtime helpers (stage set,
 * id factory, journal fold) live in `./journal.ts` and the package root.
 * @module @deepseek-ai/dsh-devflow/types
 */

import type { DevflowCardId } from './stages.ts'

export type { DevflowCardId } from './stages.ts'

/**
 * The closed set of pipeline stages a card moves through. `blocked` is not a
 * stage: it is a bypass location that remembers the stage it interrupted (see
 * {@link CardLocation}).
 */
export type DevStage =
  | 'draft'
  | 'designing'
  | 'ready'
  | 'developing'
  | 'reviewing'
  | 'testing'
  | 'done'

/** Where a card currently sits: a pipeline stage, or the `blocked` bypass. */
export type CardLocation = DevStage | 'blocked'

/** Who performed a journal action; `command` marks the human-command intervention plane. */
export type DevActor =
  | { kind: 'human'; name?: string }
  | { kind: 'agent'; session?: string }
  | { kind: 'command'; name?: string }

/** First journal entry of every card; `rev` is always 1. */
export interface JournalCreated {
  rev: number
  at: string
  type: 'created'
  by: DevActor
}

/**
 * One stage move. A move to `blocked` remembers `from`; the matching recovery
 * must return to exactly that stage.
 */
export interface JournalTransition {
  rev: number
  at: string
  type: 'transition'
  from: CardLocation
  to: CardLocation
  by?: DevActor
  reason?: string
}

/** Registration of a stage deliverable produced under `artifacts/`. */
export interface JournalArtifact {
  rev: number
  at: string
  type: 'artifact'
  path: string
  stage: DevStage
}

/** The journal entry union; the discriminant is `type`. */
export type DevflowJournalEntry = JournalCreated | JournalTransition | JournalArtifact

/** Read-side value of one card, current state derived by journal replay. */
export interface DevCard {
  id: DevflowCardId
  /** Human title from the card file's frontmatter. */
  title: string
  /** Current location derived from the journal, never from the frontmatter projection. */
  stage: CardLocation
  /** Revision of the last journal entry; optimistic-concurrency token for transitions. */
  stageRevision: number
  /** The stage a `blocked` card returns to on recovery; absent unless `stage` is `blocked`. */
  blockedFrom?: DevStage
  /** Markdown body of the card file below its frontmatter. */
  body: string
  /** Display path of the card file. */
  path: string
  /** Artifact paths registered in the journal, in registration order. */
  artifacts: string[]
}

/** Read filter accepted by {@link import('./index.ts').DevflowStore.list}. */
export interface CardFilter {
  /** Only cards currently at this location. */
  stage?: CardLocation
}
