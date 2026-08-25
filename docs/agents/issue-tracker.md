# Issue tracker

English | [中文](issue-tracker.zh.md)

Issues for this repo are local markdown files, not GitHub Issues. The `gh` CLI is unauthenticated in the working containers and `origin` points at the real upstream repository, so skills must never create remote issues or PRs to track work.

## Where issues live

- One issue per file: `.scratch/<feature>/<NNN>-<slug>.md`, where `<feature>` groups related issues and `<NNN>` is a zero-padded sequence within the feature.
- PRDs produced by planning skills (e.g. `to-prd`) live in `.agents/prd/<date>-<slug>.md`. A PRD is the specification an issue points to, not a second copy of the issue.

## Issue file format

```markdown
---
title: <one-line title>
labels: [<triage label>, ...]
date: <YYYY-MM-DD>
prd: <path to .agents/prd file, if any>
---

<body: problem, acceptance criteria, links>
```

- `labels` uses the vocabulary in [triage-labels.md](./triage-labels.md). Exactly one triage-state label per issue; skills move an issue between states by editing this field.
- Closing an issue: set `state: closed` in frontmatter and add a final `## Resolution` section. Do not delete issue files; history stays greppable.

## What skills do

- `to-issues` writes new files here with `needs-triage`.
- `triage` walks files with `needs-triage`, asks for missing info by setting `needs-info` plus a `## Questions` section, and promotes fully specified issues to `ready-for-agent` or `ready-for-human`.
- `to-prd` writes the PRD to `.agents/prd/` and stamps the linked issue (or the PRD's own frontmatter when no issue exists) `ready-for-agent`.
- `qa` reads acceptance criteria from the issue body.

There is no PR triage surface: pull requests are not a request intake channel for this tracker.
