# @deepseek-ai/dsh-client-ui-devflow

[English](README.md) | 中文

Devflow 看板插件（浏览器半边）：会话头部右对齐工具簇里的一个控件（在会话日志控件旁），其弹层从页面右上角只读渲染工作区任务看板。胶囊显示进行中卡片数（全部 `done` 时显示空闲文案），弹层按行列出每张卡：状态点、id、标题、本地化阶段（含受阻来源）与 revision。看板数据经 Remote `devflow` 命名空间到达——每次连接建立取一次（`connection/reset`，首次连接也会触发，因为插件激活先于连接），每收到一次转发的 `devflow/stage-changed` 事件再取一次——落入插件持有的可观察快照并经 hooks 隔间绑定，因此胶囊与打开的面板永远显示同一次拉取的卡片。没有 devflow 的工作区（或拉取失败）完全不渲染控件。

本插件不发出任何变更：卡片移动属于模型侧 devflow 工具与干预命令面，人工审批走现有的审批 composer——gates 插件把它们路由到 `ctx.approval`。

## Model Experience

None, as this package renders Remote-fetched board state for a human and touches no prompt, message, schema, stream, or tool result. The model's own view of the same cards stays with [`dsh-tool-devflow`](../../devflow/tool-devflow/README.zh.md).

#### KV Cache effect

None; the package never assembles or sends provider requests.

## Known Limitations and Deferred Work

- **行按设计只读** — PRD 的三操作面把语义移动留在聊天面、干预留在 `/devflow`；面板未来唯一的可操作元素是应答待审批项，如今经审批 composer 呈现。
- **每次 stage-changed 全量重拉** — 每个转发事件都完整重拉看板；增量帧等看板大到需要时再来。
