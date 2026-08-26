# @deepseek-ai/dsh-client-ui-devflow

English | [中文](README.zh.md)

Devflow board plugin, browser half: a floating control anchored at the conversation area's top-right corner through a body portal (registered on the session header's utility slot for lifecycle, rendered outside it so no header stacking context can trap it). Collapsed it is one pill with the active-card count (or an idle label when everything is `done`); expanded it adds the read-only panel — a titled header with a collapse button, one row per card (state dot, id, title, localized stage plus the blocked origin, a seven-segment stage progress bar whose reached run is toned by state, and the revision), and a totals footer. Clicking a row swaps the list for that card's read-only detail: title and identity, an enlarged pipeline naming every stage, the requirement Markdown (rendered through the shared `MarkdownText` primitive, its acceptance checklist non-interactive), the registered artifacts, the card file path, and the transition timeline — every journal entry newest-first with its actor, rework reason, approval signature, and takeover record, headed by the current lease holder with heartbeat freshness and the client-derived summary (card age, rework count; durations quietly disappear when a hand-written timestamp does not parse). A timeline agent whose session the client list knows renders as a backlink that switches to that session; a vanished session stays plain text. The detail fetches per open through the aggregated Remote `detail` face (card + entries + holder in one round trip), refreshes with the board on every forwarded devflow event, closes on a session switch (its card belongs to the old workspace) or a failed fetch, and the back control returns to the list without collapsing the panel. The board arrives through the Remote `devflow` namespace, scoped to the currently selected session: every fetch sends that session's id (never a path) and the host resolves its workspace to the devflow root, so switching sessions switches boards. It fetches once per established connection (`connection/reset`, which also fires on the first connect, since plugin activation precedes it), once per real selection change, and once per forwarded `devflow/stage-changed` or `devflow/card-created` event, so a chat-created card appears without a refresh — into a plugin-owned observable snapshot bound through the hooks compartment, so the pill and the open panel always show one fetch's cards. A workspace without devflow (or a failed fetch) renders no control at all.

The plugin issues no mutations: card moves belong to the model-facing devflow tools and the intervention command plane, and human approvals ride the existing approval composer because the gates plugin routes them over `ctx.approval`.

## Model Experience

None, as this package renders Remote-fetched board state for a human and touches no prompt, message, schema, stream, or tool result. The model's own view of the same cards stays with [`dsh-tool-devflow`](../../devflow/tool-devflow/README.md).

#### KV Cache effect

None; the package never assembles or sends provider requests.

## Known Limitations and Deferred Work

- **Rows are read-only by design** — the PRD's three-plane split keeps semantic moves in the chat plane and interventions in `/devflow`; the panel's only future affordance is answering pending approvals, which today surfaces through the approval composer instead.
- **Whole-board refetch per stage-changed** — the board refetches completely on every forwarded event; incremental frames wait for a board large enough to need them.
