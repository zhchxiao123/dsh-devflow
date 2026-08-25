# @deepseek-ai/dsh-devflow

[English](README.md) | 中文

**`ctx.devflow` 能力缝的 Service Definition**：以文件为载体、沿固定研发流水线移动的任务卡。本包拥有卡片词汇（`DevCard`、`DevStage`、journal 条目类型、branded 的 `DevflowCardId`）与供所有消费者共用的 journal 解码/回放。存储属于 [`dsh-devflow-filesystem`](../devflow-filesystem/README.zh.md) 这样的 Provider；模型工具是 [`dsh-tool-devflow`](../tool-devflow/README.zh.md)。

## 服务

`DevflowStore` 是注册在 `ctx.devflow` 上的抽象 Cordis `Service`（每个 context 只允许一个实现；重复注册抛错）。读侧：

| 方法 | 行为 |
|---|---|
| `list(filter?)` | 按 id 排序的卡片；`filter.stage` 收窄到一个当前位置。 |
| `read(id)` | 一张带 journal 推导状态的卡片；卡片缺失抛错。 |

当前状态永远来自 journal 回放；卡片文件的 frontmatter 是可重建的投影。实现必须在 journal 结构非法时读取即失败（指明文件与行号），在投影漂移时告警并覆盖，绝不采纳投影。

## 阶段与 journal

`DevStage` 是闭合联合 `draft | designing | ready | developing | reviewing | testing | done`；`blocked` 是记住被打断阶段的旁路位置（`CardLocation = DevStage | 'blocked'`）。journal 条目联合为 `created | transition | artifact`，由 `decodeJournalEntry`（持久化边界校验器）解码、`foldJournal` 折叠，后者强制：revision 从 1 连续、`created` 必须且只能是首条、transition 必须从当前位置出发、blocked 恢复必须回到被记住的阶段。

## Model Experience

Indirectly, through the model-facing tools in dsh-tool-devflow: the service interface itself registers no prompt or schema.

#### KV Cache effect

None; this package neither assembles nor sends a provider request.

## Known Limitations and Deferred Work

- **只读表面** — 仅 `list`/`read`；`transition`、租约、`devflow/*` 事件与流转 waterfall 随写路径切片到来，消费者暂时无法经此缝移动卡片。
