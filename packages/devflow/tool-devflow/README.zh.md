# @deepseek-ai/dsh-tool-devflow

[English](README.md) | 中文

模型侧的 devflow 工具：**`devflow_list`** 概览工作区任务看板，**`devflow_show`** 读取单张卡片，**`devflow_create`** 把聊天中商定的需求落成一张新 draft 卡，**`devflow_take`** 认领 ready 卡进入开发，**`devflow_transition`** 提交一次阶段移动。全部是 [`ctx.devflow`](../devflow/README.zh.md) 之上的薄 Consumer；journal 回放、边合法性与拒绝语义都在缝后面，因此结构非法的 journal 会以指明文件与行号的工具错误浮出。每个工具都作用于调用会话的工作区：会话头部带 `cwd` 的 agent 读写 `<cwd>/.devflow`，没有的调用者使用 store 配置的默认根——同一 host 上不同工作区的会话看到不同的看板。

## 契约

`devflow_list({ stage? })` 返回 `{ cards }`——每张卡的 id、标题、当前阶段与 `stageRevision`，按 id 排序；`stage` 收窄到一个位置（流水线阶段或 `blocked`）。`devflow_show({ id })` 返回卡片标题、阶段、`stageRevision`、可选的 `blockedFrom`、卡片文件路径、已登记产物与完整 Markdown 正文。

变更类工具要求归属的 agent 会话（非 agent 调用者在产生任何副作用前被拒绝）。`devflow_create({ title, body, slug? })` 以新分配的顺序号在 `draft` 创建一张卡——正文承载需求与验收标准，省略的 slug 由标题推导——并向调用 agent 的 Session 追加一条 `devflow/created` 事件；空标题、格式非法的 slug 或输掉的顺序号竞争以携带缝的稳定消息的工具错误返回。`devflow_transition({ id, to, expectedRevision, reason? })` 解析并提交一次移动；过期的 revision、非法边、缺失的打回理由或策略否决以携带缝的稳定消息的工具错误返回。`devflow_take({ id, expectedRevision })` 取得卡片独占租约并将其从 `ready -> developing`；移动失败会在拒绝到达模型前释放租约，因此失败的 take 无副作用。`devflow_attach_artifact({ id, path, expectedRevision })` 按当前阶段把阶段产物的路径记入卡片历史。每次已提交的移动向调用 agent 的 Session 追加一条 `devflow/transition` 事件（`.devflow` journal 仍是权威；该事件是会话侧痕迹）。

## 渲染意图

读取是 `read` 类的 `generic` 卡；变更是 `edit` 类的 `generic` 卡，以关键参数作为 `rawInput`。呈现器是参数的纯函数。

## Model Experience

### Tool schemas

#### What the model sees

生成的 [`devflow_*` schema](../../../docs/tool-catalog.zh.md#deepseek-aidsh-tool-devflow)：两个读取、建卡，加三个带 revision 校验的变更，描述携带阶段流水线（`draft, designing, ready, developing, reviewing, testing, done` 加 `blocked` 旁路）、乐观并发契约与声明的输出 schema。

#### Token effect

插件激活期间每次请求固定的 schema 成本；结果与列出的卡片或所示卡片正文成正比。

#### KV Cache effect

插件作用域不变时前缀稳定；激活或卸载可能使工具 schema 段及其后的复用失效。

## Known Limitations and Deferred Work

- **无编辑器跟随定位** — 呈现器是调用参数的纯函数，而卡片路径是 Provider 的部署状态，所以 `presentCall` 无法指名卡片文件；show 的结果值以 `path` 字段代替。
- **工具不为已取租约心跳** — `devflow_take` 只认领不做后台心跳，[驱动器](../devflow-driver/README.zh.md)的 `claimStaleAfterMs` 策略或一次 `/devflow takeover` 会把长时间的 take 视为过期。
