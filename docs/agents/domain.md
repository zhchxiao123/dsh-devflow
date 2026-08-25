# Domain docs

Layout: **single-context**. One domain language covers the whole monorepo; there is no `CONTEXT.md`, `CONTEXT-MAP.md`, or `docs/adr/`. Skills that would read those files read the repository's existing equivalents instead — the repo's "one home per fact" rule forbids duplicating them into new files.

## Where to read

| Skills expect | This repo provides |
|---|---|
| `CONTEXT.md` (domain language) | [`docs/glossary.md`](../glossary.md) — canonical vocabulary (capability seam, agent scope, goal, turn/step/round, Ralph, human command). [`docs/architecture.md`](../architecture.md) supplies the system map and extension-point table. |
| `docs/adr/` (architectural decisions) | `.agents/notes/` — Agent Notes. `implemented/` (under `architecture/`, `feature/`, `process/`) is current authority; `proposed/` is not yet decided; `archived/` is frozen history and must never be treated as current or edited. |
| Incident/regression history | [`docs/postmortem/`](../postmortem/) — numbered postmortems; cited by convention rules in `AGENTS.md`. |

## Consumer rules

- Use glossary terms exactly; one canonical term per concept. If a needed term is missing, add it to `docs/glossary.md` rather than coining a synonym locally.
- Before changing anything under `packages/`, respect `docs/architecture.md` and the per-package rules in `packages/AGENTS.md`; before lifecycle/concurrency/teardown work, read `docs/defensive-patterns.md`.
- Non-trivial changes add an Agent Note in the same PR (`.agents/notes/README.md` owns scope and format) — this is the repo's ADR mechanism.
- Bilingual policy, word budgets, and doc placement rules live in `docs/AGENTS.md`; these three `docs/agents/*.md` files are agent-workflow configuration, not product documentation, and are English-only by design.
