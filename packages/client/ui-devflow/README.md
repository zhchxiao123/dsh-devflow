# @deepseek-ai/dsh-client-ui-devflow

English | [中文](README.zh.md)

Devflow board plugin, browser half: one control in the session header's right-aligned utility cluster (beside the session-log control) whose popover renders the workspace task board read-only from the page's top-right corner. The pill shows the active-card count (or an idle label when everything is `done`), and its popover lists every card with a state dot, id, title, localized stage (plus the blocked origin), and revision. The board arrives through the Remote `devflow` namespace — one fetch per established connection (`connection/reset`, which also fires on the first connect, since plugin activation precedes it) and one per forwarded `devflow/stage-changed` event — into a plugin-owned observable snapshot bound through the hooks compartment, so the pill and the open panel always show one fetch's cards. A workspace without devflow (or a failed fetch) renders no control at all.

The plugin issues no mutations: card moves belong to the model-facing devflow tools and the intervention command plane, and human approvals ride the existing approval composer because the gates plugin routes them over `ctx.approval`.

## Model Experience

None, as this package renders Remote-fetched board state for a human and touches no prompt, message, schema, stream, or tool result. The model's own view of the same cards stays with [`dsh-tool-devflow`](../../devflow/tool-devflow/README.md).

#### KV Cache effect

None; the package never assembles or sends provider requests.

## Known Limitations and Deferred Work

- **Rows are read-only by design** — the PRD's three-plane split keeps semantic moves in the chat plane and interventions in `/devflow`; the panel's only future affordance is answering pending approvals, which today surfaces through the approval composer instead.
- **Whole-board refetch per stage-changed** — the board refetches completely on every forwarded event; incremental frames wait for a board large enough to need them.
