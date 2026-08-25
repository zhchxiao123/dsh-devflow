# Triage labels

English | [中文](triage-labels.zh.md)

Label strings used by the `triage` skill (and read by `to-issues`, `to-prd`, `qa`) in local issue frontmatter. All five roles use their default strings; there is no legacy vocabulary to map.

| Role | String | Meaning |
|---|---|---|
| needs-triage | `needs-triage` | A maintainer still needs to evaluate this issue. |
| needs-info | `needs-info` | Waiting on the reporter; open questions live in the issue's `## Questions` section. |
| ready-for-agent | `ready-for-agent` | Fully specified; an AFK agent can pick it up with no human context. |
| ready-for-human | `ready-for-human` | Needs human implementation or judgment. |
| wontfix | `wontfix` | Will not be actioned; the closing note states why. |

An issue carries exactly one of these at a time. Additional non-triage labels (e.g. `kind/feature`, `area/*` mirroring the repository's GitHub label taxonomy) may coexist in the same `labels` list; triage skills ignore them.
