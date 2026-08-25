# @deepseek-ai/dsh-devflow-filesystem

[English](README.md) | 中文

[`ctx.devflow`](../devflow/README.zh.md) 缝的文件系统 Service Provider。卡片存放在 `<root>/tasks/<id>/` 下——目录名为 `<seq>-<slug>`，创建后不变——包含 `card.md`（YAML frontmatter 投影 + Markdown 正文）与追加式的 `journal.jsonl`（权威历史）。

## 读取行为

`list` 扫描 `<root>/tasks`（根目录缺失时返回空列表；非卡片目录的条目被跳过），`read` 加载单张卡片。每次加载都经 Definition 的 fold 回放 `journal.jsonl`：非法 JSON 行、畸形条目或断裂的流都会以指明文件与行号的错误使读取失败——卡片绝不被静默跳过。`card.md` frontmatter 要求 `title`；其 `stage`/`stageRevision` 字段是投影，漂移时告警并被 journal 覆盖。缺失任一必需文件的卡片以该文件名报错。

## 配置

```yaml
- id: devflow
  name: '@deepseek-ai/dsh-devflow-filesystem'
  config:
    root: .devflow
```

| 键 | 默认值 | 含义 |
|---|---|---|
| `root` | `.devflow` | devflow 根目录；相对路径按进程 cwd 解析。 |

## Model Experience

Indirectly, through the model-facing tools in dsh-tool-devflow: the store backend registers no prompt or schema.

#### KV Cache effect

None; this package neither assembles nor sends a provider request.

## Known Limitations and Deferred Work

- **只读 Provider** — 流转、journal 追加、租约与投影原子重写随写路径切片到来；在那之前唯一的写入者是人和外部进程。
- **无变更监听** — 读取按需进行；阶段驱动器的唤醒监听随 driver 切片到来。
