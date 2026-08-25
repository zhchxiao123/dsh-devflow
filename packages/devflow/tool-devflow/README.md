# @deepseek-ai/dsh-tool-devflow

English | [中文](README.zh.md)

The model-facing devflow read tools: **`devflow_list`** surveys the workspace task board and **`devflow_show`** reads one card. Both are thin Consumers over [`ctx.devflow`](../devflow/README.md); journal replay, drift handling, and fail-loud semantics live behind the seam, so a structurally invalid journal surfaces as a tool error naming the file and line.

## Contract

`devflow_list({ stage? })` returns `{ cards }` — id, title, current stage, and `stageRevision` per card, ordered by id; `stage` narrows to one location (a pipeline stage or `blocked`). `devflow_show({ id })` returns the card's title, stage, `stageRevision`, optional `blockedFrom`, card-file path, registered artifacts, and full Markdown body. Neither tool mutates anything; transitions arrive with the write-path slice as separate tools.

## Render intent

Both calls are `generic` cards of kind `read`: the list titles itself with the optional stage filter, the show call carries the card id as `rawInput`. Presenters are pure functions of arguments.

## Model Experience

### Tool schemas

#### What the model sees

The generated [`devflow_list` and `devflow_show` schemas](../../../docs/tool-catalog.md#deepseek-aidsh-tool-devflow): two read-only tools whose descriptions carry the stage pipeline (`draft, designing, ready, developing, reviewing, testing, done` plus the `blocked` bypass) and result fields as declared output schemas.

#### Token effect

Fixed schema cost per request while the plugin is active; results are proportional to the listed cards or the shown card body.

#### KV Cache effect

Prefix-stable while the plugin scope is unchanged; activation or disposal may invalidate reuse from the tool-schema section onward.

## Known Limitations and Deferred Work

- **No editor follow-along locations** — presenters are pure functions of call arguments and the card path is provider deployment state, so `presentCall` cannot name the card file; the result value carries `path` instead.
- **Read-only tools** — `devflow_take`/`devflow_transition` arrive with the write-path slice.
