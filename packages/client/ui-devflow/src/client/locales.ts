/** `devflow` namespace dictionaries. */

/** Dictionary namespace owned by this plugin. */
export const NS = 'devflow'

/** Simplified Chinese dictionary (the key-set source of truth). */
export const zh = {
  'pill.active.one': '{count} 张研发卡进行中',
  'pill.active.other': '{count} 张研发卡进行中',
  'pill.idle': '研发看板',
  'board.aria': '研发流程看板',
  'panel.title': '研发流程',
  'panel.collapse': '收起看板',
  'panel.summary': '{total} 张卡片 · {done} 张已完成',
  'stage.draft': '需求草稿',
  'stage.designing': '方案设计',
  'stage.ready': '待开发',
  'stage.developing': '开发中',
  'stage.reviewing': '评审',
  'stage.testing': '验证',
  'stage.done': '已完成',
  'stage.blocked': '受阻',
  'row.revision': 'rev {revision}',
  'row.blockedFrom': '来自 {stage}',
  'row.open': '查看 {id} 详情',
  'detail.aria': '卡片详情',
  'detail.back': '返回列表',
  'detail.loading': '加载中…',
  'detail.artifacts': '阶段产物',
  'detail.artifacts.none': '暂无产物',
} as const

/** Locale key set of the `devflow` namespace. */
export type DevflowKey = keyof typeof zh

/** English dictionary, key-identical to the Chinese source of truth. */
export const en: Record<DevflowKey, string> = {
  'pill.active.one': '{count} devflow card in progress',
  'pill.active.other': '{count} devflow cards in progress',
  'pill.idle': 'Devflow board',
  'board.aria': 'Devflow board',
  'panel.title': 'Devflow',
  'panel.collapse': 'Collapse board',
  'panel.summary': '{total} cards · {done} done',
  'stage.draft': 'draft',
  'stage.designing': 'designing',
  'stage.ready': 'ready',
  'stage.developing': 'developing',
  'stage.reviewing': 'reviewing',
  'stage.testing': 'testing',
  'stage.done': 'done',
  'stage.blocked': 'blocked',
  'row.revision': 'rev {revision}',
  'row.blockedFrom': 'from {stage}',
  'row.open': 'Open {id} detail',
  'detail.aria': 'Card detail',
  'detail.back': 'Back to board',
  'detail.loading': 'Loading…',
  'detail.artifacts': 'Artifacts',
  'detail.artifacts.none': 'No artifacts yet',
}
