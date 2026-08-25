# @deepseek-ai/dsh-devflow-gates

English | [中文](README.zh.md)

Command gate policies on the [`devflow/transition`](../devflow/README.md) waterfall: a configured edge runs its gate commands through `ctx.shell` before the journal commits, and a failing command vetoes the move with a bounded output summary in the rejection reason. Gate commands live entirely in deployment configuration — global per-edge lists plus per-card overrides keyed by card id — never in the card's writable files, so a developing agent cannot rewrite its own gates.

## Behavior

For an attempt on edge `from->to`, the guarding commands are `cards[<card id>][edge]` when present, else `edges[edge]`, else none (an ungated edge delegates untouched). Commands run in order through `ctx.shell.resolve`/`run` with the executor's defaults; the first non-zero exit (or kill) vetoes without running later commands, carrying `gate command failed: <command> (exit N | killed): <stderr+stdout summary>` truncated at `maxFailureOutputChars`. All-green gates delegate to the remaining waterfall listeners.

## Config

```yaml
- id: devflow-gates
  name: '@deepseek-ai/dsh-devflow-gates'
  config:
    edges:
      'developing->reviewing': ['pnpm run test']
    cards:
      0042-retry-backoff:
        'developing->reviewing': ['pnpm run test -- packages/llm']
    maxFailureOutputChars: 2000
```

| Key | Default | Meaning |
|---|---|---|
| `edges` | `{}` | Global gate commands per `from->to` edge. |
| `cards` | `{}` | Per-card overrides replacing the global list for that edge. |
| `maxFailureOutputChars` | `2000` | Character cap for the failure-output summary in a veto reason. |

An edge key not of the form `<from>-><to>` with known location names fails the load.

## Model Experience

None, as gate vetoes reach a model only through the devflow tools' rejection text; this plugin registers no prompt or schema.

#### KV Cache effect

None; this package neither assembles nor sends a provider request.

## Known Limitations and Deferred Work

- **No human-approval gates yet** — this plugin runs commands only; approval edges over `ctx.interaction` arrive with the next PRD slice.
- **Gate commands run with the executor's default working directory and timeout** — per-edge cwd/timeout overrides wait for a consumer that needs them.
