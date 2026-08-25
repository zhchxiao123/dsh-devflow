# Domain docs

[English](domain.md) | 中文

布局：**single-context**。一套领域语言覆盖整个 monorepo；没有 `CONTEXT.md`、`CONTEXT-MAP.md` 或 `docs/adr/`。会读取那些文件的技能改读本仓库既有的等价物——仓库的"one home per fact"规则禁止把它们复制成新文件。

## 读取位置

| 技能预期 | 本仓库提供 |
|---|---|
| `CONTEXT.md`（领域语言） | [`docs/glossary.md`](../glossary.zh.md) —— 规范词汇（capability seam、agent scope、goal、turn/step/round、Ralph、human command）。[`docs/architecture.md`](../architecture.zh.md) 提供系统地图与扩展点表。 |
| `docs/adr/`（架构决策） | `.agents/notes/` —— Agent Notes。`implemented/`（含 `architecture/`、`feature/`、`process/`）是现行权威；`proposed/` 尚未决定；`archived/` 是冻结历史，绝不能当作现状权威或编辑。 |
| 事故/回归历史 | [`docs/postmortem/`](../postmortem/) —— 编号的 postmortem；被 `AGENTS.md` 的约定规则引用。 |

## 消费规则

- 精确使用 glossary 术语；一个概念一个规范词。缺词时补进 `docs/glossary.md`，而不是就地造同义词。
- 改动 `packages/` 下任何内容前遵守 `docs/architecture.md` 与 `packages/AGENTS.md` 的包级规则；做生命周期/并发/teardown 工作前读 `docs/defensive-patterns.md`。
- 非平凡改动在同一 PR 附 Agent Note（`.agents/notes/README.md` 拥有范围与格式）——这是本仓库的 ADR 机制。
- 双语政策、字数预算与文档归属规则在 `docs/AGENTS.md`；这三个 `docs/agents/*.md` 文件是 agent 工作流配置而非产品文档。
