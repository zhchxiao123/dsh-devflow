# Agent Note: devflow — 能力缝后的文件任务卡

Status: implemented

[English](2026-08-25-devflow-file-based-task-cards.md) | 中文

## Problem

Harness 没有任何跨会话、跨 agent 的研发工作记录：todo 是会话内的，goal 是单会话单目标，workflow run 是一次前台执行。没有东西能以"人、git、CI 与 agent 都无需服务即可读写"的形式回答"这件工作在哪个阶段、谁持有、历史如何"。PRD（`.agents/prd/2026-08-25-devflow-file-based-dev-state.md`）要求状态载体是带可审计、可回放历史的文件。

## Decision

`packages/devflow/` 下的新能力缝 `ctx.devflow`，自始三角色齐备：

- `dsh-devflow`（Service Definition）拥有词汇——`DevCard`、闭合的 `DevStage` 联合（`draft | designing | ready | developing | reviewing | testing | done`，`blocked` 为记住来源阶段的旁路位置）、branded 的 `DevflowCardId`、journal 条目联合——以及所有消费者共用的 journal 解码/回放与抽象 `DevflowStore`。
- `dsh-devflow-filesystem`（Service Provider）把卡片映射到 `<root>/tasks/<id>/` 目录：`card.md`（YAML frontmatter 投影 + Markdown 正文）与追加式 `journal.jsonl`。
- `dsh-tool-devflow`（Consumer）注册读工具 `devflow_list` / `devflow_show`。

journal 是权威、frontmatter 是投影：读取回放 journal（`foldJournal` 强制 revision 连续、created 首条、从当前位置出发、blocked 精确恢复），结构非法的 journal 以指明文件与行号的错误使读取失败，投影漂移被告警并覆盖。这与 session log 的 event-sourcing 姿势同构，后续切片可以在"model-visible ⟺ logged"不破的前提下记录 agent 触发的流转。

本切片只交付读路径。写路径（带 revision CAS 与 `devflow/transition` waterfall 的流转管线、租约）、`devflow/*` 事件及其 revision 单调不变量、门禁、驱动器与 UI 作为 PRD 的后续切片落地——按仓库的 dead-vocabulary 门禁，事件词汇与它的第一个 dispatcher 同切片声明，绝不提前。

## Alternatives considered

- **按阶段分目录（在阶段文件夹间移动卡片文件）** — 拒绝：改名破坏 watcher 身份与 git 连续性，且状态流转会落在一次无法携带校验管线的文件系统移动里。
- **frontmatter 作权威、无 journal** — 拒绝：没有审计链，损坏或手改后无法回放，并发写入者会静默互相覆盖。
- **单一包** — 拒绝：缝的三角色独立演化（未来的 GitHub Issues 或 SQLite Provider 不得触碰工具包），glossary 的 capability-seam 规则要求完整三元组。

## Consequences

人可以手改卡片，Provider 以 journal 收敛而非信任编辑——换来了可审计性，代价是每张卡必须有 journal 文件，且 fail-loud 读取会让畸形 journal 阻塞该卡直到修复。读写拆分意味着本切片无法移动卡片；在写路径切片落地前，消费者看到的是只读缝。
