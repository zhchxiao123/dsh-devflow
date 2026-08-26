# @deepseek-ai/dsh-client-ui-devflow

[English](README.md) | 中文

Devflow 看板插件（浏览器半边）：经 body portal 锚定在对话区右上角的悬浮控件（注册在会话头部工具 slot 上只为生命周期，渲染在其外，头部的层叠上下文因此困不住它）。收起态是一颗显示进行中数量的胶囊（全部 `done` 时显示空闲文案）；展开态加上只读面板——带收起按钮的标题栏、每卡一行（状态点、id、标题、本地化阶段含受阻来源、按状态着色的七段阶段进度条、revision），以及汇总 footer。点击一行,列表切换为该卡的只读详情:标题与身份、标注全部阶段名的放大流水线、需求正文 Markdown(经共享的 `MarkdownText` 渲染件,验收清单不可交互)、已登记产物、卡片文件路径,以及流转时间线——每条 journal 记录从新到旧呈现执行者、打回原因、审批签名与接管记录,头部是带心跳新鲜度的当前租约持有者与客户端派生汇总(卡龄、打回次数;手写时间戳不可解析时时长静默省略)。时间线上客户端会话列表认识的 agent 渲染为可点击反链、切到那次会话;已消失的会话保持纯文本。详情在每次打开时经聚合的 Remote `detail` 面拉取(卡 + 条目 + 持有者一次往返),随每个转发的 devflow 事件与看板一同刷新,切换会话(卡片属于旧工作区)或拉取失败即关闭,返回控件回到列表且不收起面板。看板数据经 Remote `devflow` 命名空间到达，并以当前选中会话为作用域：每次拉取只发送该会话的 id（绝不发路径），host 把它的工作区解析成 devflow 根，切换会话即切换看板。每次连接建立取一次（`connection/reset`，首次连接也会触发，因为插件激活先于连接），每次真实的选择变化取一次，每收到一次转发的 `devflow/stage-changed` 或 `devflow/card-created` 事件再取一次，聊天建的卡因此无需刷新即出现——落入插件持有的可观察快照并经 hooks 隔间绑定，因此胶囊与打开的面板永远显示同一次拉取的卡片。没有 devflow 的工作区（或拉取失败）完全不渲染控件。

本插件不发出任何变更：卡片移动属于模型侧 devflow 工具与干预命令面，人工审批走现有的审批 composer——gates 插件把它们路由到 `ctx.approval`。

## Model Experience

None, as this package renders Remote-fetched board state for a human and touches no prompt, message, schema, stream, or tool result. The model's own view of the same cards stays with [`dsh-tool-devflow`](../../devflow/tool-devflow/README.zh.md).

#### KV Cache effect

None; the package never assembles or sends provider requests.

## Known Limitations and Deferred Work

- **行按设计只读** — PRD 的三操作面把语义移动留在聊天面、干预留在 `/devflow`；面板未来唯一的可操作元素是应答待审批项，如今经审批 composer 呈现。
- **每次 stage-changed 全量重拉** — 每个转发事件都完整重拉看板；增量帧等看板大到需要时再来。
