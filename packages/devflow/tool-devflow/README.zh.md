# @deepseek-ai/dsh-tool-devflow

[English](README.md) | 中文

模型侧的 devflow 读工具：**`devflow_list`** 概览工作区任务看板，**`devflow_show`** 读取单张卡片。二者都是 [`ctx.devflow`](../devflow/README.zh.md) 之上的薄 Consumer；journal 回放、漂移处理与 fail-loud 语义都在缝后面，因此结构非法的 journal 会以指明文件与行号的工具错误浮出。

## 契约

`devflow_list({ stage? })` 返回 `{ cards }`——每张卡的 id、标题、当前阶段与 `stageRevision`，按 id 排序；`stage` 收窄到一个位置（流水线阶段或 `blocked`）。`devflow_show({ id })` 返回卡片标题、阶段、`stageRevision`、可选的 `blockedFrom`、卡片文件路径、已登记产物与完整 Markdown 正文。两个工具都不做任何修改；流转工具随写路径切片单独到来。

## 渲染意图

两个调用都是 `read` 类的 `generic` 卡：list 的标题带上可选的阶段过滤，show 以卡片 id 作为 `rawInput`。呈现器是参数的纯函数。

## Model Experience

### Tool schemas

#### What the model sees

生成的 [`devflow_list` 与 `devflow_show` schema](../../../docs/tool-catalog.zh.md#deepseek-aidsh-tool-devflow)：两个只读工具，描述携带阶段流水线（`draft, designing, ready, developing, reviewing, testing, done` 加 `blocked` 旁路），结果字段以声明的输出 schema 表达。

#### Token effect

插件激活期间每次请求固定的 schema 成本；结果与列出的卡片或所示卡片正文成正比。

#### KV Cache effect

插件作用域不变时前缀稳定；激活或卸载可能使工具 schema 段及其后的复用失效。

## Known Limitations and Deferred Work

- **无编辑器跟随定位** — 呈现器是调用参数的纯函数，而卡片路径是 Provider 的部署状态，所以 `presentCall` 无法指名卡片文件；结果值以 `path` 字段代替。
- **只读工具** — `devflow_take`/`devflow_transition` 随写路径切片到来。
