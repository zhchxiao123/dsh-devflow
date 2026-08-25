# @deepseek-ai/dsh-devflow-gates

[English](README.md) | 中文

[`devflow/transition`](../devflow/README.zh.md) waterfall 上的命令门禁策略：配置了门禁的边在 journal 提交前经 `ctx.shell` 运行其门禁命令，失败的命令以携带有界输出摘要的拒绝理由否决移动。门禁命令完全存在于部署配置中——全局按边列表加按卡片 id 的覆盖——绝不在卡片的可写文件里，因此开发中的 agent 无法改写自己的门禁。

## 行为

对边 `from->to` 的一次尝试，守卫命令为存在时的 `cards[<卡片 id>][edge]`，否则 `edges[edge]`，否则无（无门禁的边原样委派）。命令按序经 `ctx.shell.resolve`/`run` 以执行器默认值运行；第一个非零退出（或被杀）即否决且不再运行后续命令，携带 `gate command failed: <command> (exit N | killed): <stderr+stdout 摘要>`，按 `maxFailureOutputChars` 截断。全绿门禁委派给其余 waterfall 监听器。

## 配置

```yaml
- id: devflow-gates
  name: '@deepseek-ai/dsh-devflow-gates'
  config:
    edges:
      'developing->reviewing': ['pnpm run test']
    cards:
      0042-retry-backoff:
        'developing->reviewing': ['pnpm run test -- packages/llm']
    maxFailureOutputChars: 2000
```

| 键 | 默认值 | 含义 |
|---|---|---|
| `edges` | `{}` | 按 `from->to` 边的全局门禁命令。 |
| `cards` | `{}` | 按卡片覆盖，替换该边的全局列表。 |
| `maxFailureOutputChars` | `2000` | 否决理由中失败输出摘要的字符上限。 |

不是 `<from>-><to>` 形式或含未知位置名的边键使加载失败。

## Model Experience

None, as gate vetoes reach a model only through the devflow tools' rejection text; this plugin registers no prompt or schema.

#### KV Cache effect

None; this package neither assembles nor sends a provider request.

## Known Limitations and Deferred Work

- **尚无人工审批门禁** — 本插件只运行命令；经 `ctx.interaction` 的审批边随下一个 PRD 切片到来。
- **门禁命令以执行器默认工作目录与超时运行** — 按边的 cwd/超时覆盖等待有需要的消费者。
