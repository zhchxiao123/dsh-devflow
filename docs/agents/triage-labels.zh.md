# Triage 标签

[English](triage-labels.md) | 中文

`triage` 技能（以及 `to-issues`、`to-prd`、`qa`）在本地工单 frontmatter 里使用的标签字符串。五个角色全部使用默认字符串；没有需要映射的历史词汇。

| 角色 | 字符串 | 含义 |
|---|---|---|
| needs-triage | `needs-triage` | 维护者尚需评估此工单。 |
| needs-info | `needs-info` | 等待报告人；开放问题在工单的 `## Questions` 小节。 |
| ready-for-agent | `ready-for-agent` | 规格完整；AFK agent 可在无人类上下文的情况下认领。 |
| ready-for-human | `ready-for-human` | 需要人类实现或判断。 |
| wontfix | `wontfix` | 不予处理；关闭说明写明原因。 |

一个工单同时只携带其中一个。其他非 triage 标签（如镜像仓库 GitHub 标签分类法的 `kind/feature`、`area/*`）可以共存于同一 `labels` 列表；triage 技能忽略它们。
