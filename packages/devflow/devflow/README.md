# @deepseek-ai/dsh-devflow

English | [中文](README.zh.md)

Service Definition for the **`ctx.devflow` capability seam**: file-backed task cards moving through a fixed development pipeline. This package owns the card vocabulary (`DevCard`, `DevStage`, journal entry types, the branded `DevflowCardId`) and the journal decode/replay shared by every consumer. Storage belongs to a provider such as [`dsh-devflow-filesystem`](../devflow-filesystem/README.md); the model-facing tools are [`dsh-tool-devflow`](../tool-devflow/README.md).

## Service

`DevflowStore` is an abstract Cordis `Service` on `ctx.devflow` (one implementation per context; a second registration throws). Read side:

| Method | Behavior |
|---|---|
| `list(filter?)` | Cards ordered by id; `filter.stage` narrows to one current location. |
| `read(id)` | One card with journal-derived state; a missing card throws. |

Current state always comes from journal replay; a card file's frontmatter is a rebuildable projection. Implementations must fail a read loudly on a structurally invalid journal (naming file and line) and must warn-and-override on projection drift, never adopt it.

## Stages and journal

`DevStage` is the closed union `draft | designing | ready | developing | reviewing | testing | done`; `blocked` is a bypass location that remembers the stage it interrupted (`CardLocation = DevStage | 'blocked'`). The journal entry union is `created | transition | artifact`, decoded by `decodeJournalEntry` (the durable-boundary validator) and folded by `foldJournal`, which enforces: contiguous revisions from 1, `created` first and only first, transitions departing the current location, and blocked recovery returning exactly to the remembered stage.

## Model Experience

Indirectly, through the model-facing tools in dsh-tool-devflow: the service interface itself registers no prompt or schema.

#### KV Cache effect

None; this package neither assembles nor sends a provider request.

## Known Limitations and Deferred Work

- **Read-only surface** — `list`/`read` only; `transition`, claims, the `devflow/*` events, and the transition waterfall arrive with the write-path slice, so consumers cannot yet move a card through this seam.
