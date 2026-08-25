# @deepseek-ai/dsh-devflow-filesystem

English | [中文](README.zh.md)

Filesystem Service Provider for the [`ctx.devflow`](../devflow/README.md) seam. Cards live under `<root>/tasks/<id>/` — a directory named `<seq>-<slug>`, stable from creation — as a `card.md` (YAML frontmatter projection plus Markdown body) and an append-only `journal.jsonl`, the authoritative history.

## Read behavior

`list` scans `<root>/tasks` (a missing root lists empty; entries that are not card directories are skipped), `read` loads one card. Every load replays `journal.jsonl` through the Definition's fold: an invalid JSON line, a malformed entry, or a broken stream fails the read with an error naming the file and line — a card is never silently skipped. The `card.md` frontmatter requires `title`; its `stage`/`stageRevision` fields are projections, warned and overridden by the journal on drift. A card missing either required file fails loudly naming that file.

## Config

```yaml
- id: devflow
  name: '@deepseek-ai/dsh-devflow-filesystem'
  config:
    root: .devflow
```

| Key | Default | Meaning |
|---|---|---|
| `root` | `.devflow` | Devflow root directory; a relative path resolves against the process cwd. |

## Model Experience

Indirectly, through the model-facing tools in dsh-tool-devflow: the store backend registers no prompt or schema.

#### KV Cache effect

None; this package neither assembles nor sends a provider request.

## Known Limitations and Deferred Work

- **Read-only provider** — transitions, journal appends, claim leases, and the atomic projection rewrite arrive with the write-path slice; until then the only writers are humans and external processes.
- **No change watching** — reads are on-demand; the stage driver's wake-up watching arrives with the driver slice.
