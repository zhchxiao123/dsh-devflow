# Issue tracker

[English](issue-tracker.md) | 中文

本仓库的工单是本地 markdown 文件，不是 GitHub Issues。工作容器中的 `gh` CLI 未认证，且 `origin` 指向真实上游仓库，因此技能绝不能通过创建远端 issue 或 PR 来跟踪工作。

## 工单位置

- 一个工单一个文件：`.scratch/<feature>/<NNN>-<slug>.md`，其中 `<feature>` 归组相关工单，`<NNN>` 是该 feature 内补零的序号。
- 规划技能（如 `to-prd`）产出的 PRD 放在 `.agents/prd/<date>-<slug>.md`。PRD 是工单指向的规格说明，不是工单的第二份拷贝。

## 工单文件格式

```markdown
---
title: <one-line title>
labels: [<triage label>, ...]
date: <YYYY-MM-DD>
prd: <path to .agents/prd file, if any>
---

<body: problem, acceptance criteria, links>
```

- `labels` 使用 [triage-labels.md](./triage-labels.zh.md) 的词汇表。每个工单同时只挂一个 triage 状态标签；技能通过编辑该字段在状态间移动工单。
- 关闭工单：在 frontmatter 里设置 `state: closed` 并追加 `## Resolution` 末节。不要删除工单文件；历史保持可检索。

## 技能行为

- `to-issues` 在此写入带 `needs-triage` 的新文件。
- `triage` 遍历带 `needs-triage` 的文件，通过设置 `needs-info` 与 `## Questions` 小节询问缺失信息，把规格完整的工单晋升为 `ready-for-agent` 或 `ready-for-human`。
- `to-prd` 把 PRD 写入 `.agents/prd/`，并给关联的工单（无工单时给 PRD 自身的 frontmatter）盖上 `ready-for-agent`。
- `qa` 从工单正文读取验收标准。

没有 PR triage 面：pull request 不是本 tracker 的请求入口。
