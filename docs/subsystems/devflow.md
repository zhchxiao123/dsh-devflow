# Devflow task cards

English | [中文](devflow.zh.md)

Types shared by the file-backed task-card seam and its consumers. The [devflow Agent Note](../../.agents/notes/implemented/feature/2026-08-25-devflow-file-based-task-cards.md) owns the seam decisions; this page records the exact fields and variants from [`packages/devflow/devflow/src/types.ts`](../../packages/devflow/devflow/src/types.ts).

## Identity and stages

`DevflowCardId` is a [branded id](core.md#branded-ids) equal to the card's directory name (`<seq>-<slug>`), stable from creation. `DevStage` is the closed pipeline union; `blocked` is a bypass location, not a stage, and a blocked card remembers the stage it interrupted.

```ts type-equiv
type DevStage =
  | 'draft'
  | 'designing'
  | 'ready'
  | 'developing'
  | 'reviewing'
  | 'testing'
  | 'done'
type CardLocation = DevStage | 'blocked'
```

## Journal entries

The append-only journal is the authoritative card history; the card file's frontmatter is a rebuildable projection. `decodeJournalEntry` validates each parsed line at the durable boundary, and `foldJournal` enforces contiguous revisions from 1, `created` first and only first, transitions departing the current location, and exact blocked recovery.

```ts type-equiv
type DevActor =
  | { kind: 'human'; name?: string }
  | { kind: 'agent'; session?: string }
  | { kind: 'command'; name?: string }
interface JournalCreated {
  rev: number
  at: string
  type: 'created'
  by: DevActor
}
interface JournalTransition {
  rev: number
  at: string
  type: 'transition'
  from: CardLocation
  to: CardLocation
  by?: DevActor
  reason?: string
}
interface JournalArtifact {
  rev: number
  at: string
  type: 'artifact'
  path: string
  stage: DevStage
}
type DevflowJournalEntry = JournalCreated | JournalTransition | JournalArtifact
```

## Read values

```ts type-equiv
interface DevCard {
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
interface CardFilter {
  /** Only cards currently at this location. */
  stage?: CardLocation
}
```

## Service behavior

The abstract [`DevflowStore`](../../packages/devflow/devflow/src/index.ts) Service Definition specifies journal-authoritative `list`/`read` with fail-loud invalid journals and warn-and-override projection drift; [`FilesystemDevflowStore`](../../packages/devflow/devflow-filesystem/src/index.ts) is the file Service Provider and [`dsh-tool-devflow`](../../packages/devflow/tool-devflow/README.md) the model-facing Consumer. The write path (transitions, claims, the `devflow/transition` waterfall) lands with the later PRD slices.

<!-- BEGIN GENERATED cordis-surface (gen-cordis-catalog.ts) — do not edit between markers -->

<a id="cordis-surface"></a>

## Cordis API

Generated from source by `scripts/gen-cordis-catalog.ts` (verified fresh by `pnpm run verify-cordis-catalog` in doc-sync; regenerate with `pnpm run gen-cordis-catalog`) — the language sides differ only in locale-specific paired document paths. Signature blocks use a `ts cordis-catalog` fence and keep the original source JSDoc; dispatch modes are defined in the [primer](../cordis-primer.md#dispatch-modes), and the framework-inherited `ctx` API lives in [cordis-api/inherited.md](../cordis-api/inherited.md).

<a id="ctxdevflow--devflowstore-abstract-seam"></a>

### `ctx.devflow` — `DevflowStore` (abstract seam)

Abstract task-card store registered as `ctx.devflow` (one implementation per context; loading a second throws, cordis' standard duplicate-service behavior). Subclass, implement the abstract methods, and load the subclass as a plugin.

Implementations must honor these read-side semantics:

- Current state comes from journal replay (foldJournal); the card file's frontmatter is a projection. On disagreement the journal wins and the drift is warned, never silently adopted.
- A structurally invalid journal fails the read loudly, naming the file and line; a card is never silently skipped.

```ts cordis-catalog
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
```

Source: [`packages/devflow/devflow/src/index.ts`](../../packages/devflow/devflow/src/index.ts)
<!-- END GENERATED cordis-surface -->
