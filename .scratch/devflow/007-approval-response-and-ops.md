---
title: 'devflow 审批应答 + /devflow 干预命令 + 归档收尾'
labels: [kind/feature, ready-for-agent]
date: 2026-08-25
prd: .agents/prd/2026-08-25-devflow-file-based-dev-state.md
---

## Parent

PRD：`.agents/prd/2026-08-25-devflow-file-based-dev-state.md`

## What to build

操作面收尾。面板增加唯一可操作元素：审批行（批准/打回按钮），它是对 gates 挂起的 pending interaction 请求的**应答**——与工具权限确认同通道，不是 devflow mutation 动词；应答后流转在 host 侧照常走 waterfall 提交，journal 记 `by: human`。`/devflow` human command 承载确定性人工干预：强制流转、恢复 blocked、接管过期租约——经命令面执行，不产生模型 turn。done 卡片按月归档到归档目录，活跃目录保持小。

## Acceptance criteria

- [ ] 面板审批行批准 → 流转提交、journal 签字 human、面板与聊天流同步更新；打回 → 否决带理由
- [ ] 同一审批请求被两个窗口同时应答时恰好一次生效，另一次收到已应答提示
- [ ] `/devflow` 强制流转与恢复 blocked 正确写 journal（标注命令面来源），不出现模型 turn
- [ ] `/devflow` 接管过期租约后原持有 agent 的后续提交被 CAS 拒绝
- [ ] done 卡归档后 list 默认不含它、按需可查；归档卡的 journal 完整保留
- [ ] snapshot：命令面干预的转写；GIF：面板内完成一次审批

## Blocked by

- `.scratch/devflow/004-human-approval-interaction.md`
- `.scratch/devflow/006-web-readonly-panel.md`
