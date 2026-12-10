import actorGuide from './docs/actor-guide.md?raw'
import reputationGuide from './docs/reputation-guide.md?raw'
import resourceOrganization from './docs/resource-organization.md?raw'
import explorerShell from './docs/explorer-shell.md?raw'
import panelLayout from './docs/panel-layout.md?raw'
import javascriptLanguage from './docs/javascript-language.md?raw'
import scriptResources from './docs/script-resources.md?raw'
import entityGuide from './docs/entity-guide.md?raw'
import nodeEditor from './docs/node-editor.md?raw'
import collaborationService from './docs/collaboration-service.md?raw'
import agentRuntime from './docs/agent-runtime.md?raw'
import collaborationGuide from './docs/collaboration-guide.md?raw'
import collaborationProgramming from './docs/collaboration-programming.md?raw'
import browserCache from './docs/browser-cache.md?raw'
import activityList from './docs/activity-list.md?raw'
import ideChrome from './docs/ide-chrome.md?raw'
import welcome from './docs/welcome.md?raw'
import docs from './docs/docs.md?raw'
import hanshuSyntax from './docs/hanshu-syntax.md?raw'
import charSyntax from './docs/char-syntax.md?raw'
import hscMachine from './docs/hsc-machine.md?raw'
import hscMachineFramework from './docs/hsc-machine-framework.md?raw'
import kitGuide from './docs/kit-guide.md?raw'
import shopGuide from './docs/shop-guide.md?raw'
import kitExpr from './docs/kit-expr.md?raw'
import kitRuntime from './docs/kit-runtime.md?raw'
import tnbtJson from './docs/tnbt-json.md?raw'
import itemGuide from './docs/item-guide.md?raw'
import gameDevServer from './docs/game-dev-server.md?raw'
import gameplayWorkspace from './docs/gameplay-workspace.md?raw'
import audiovisualWorkspace from './docs/audiovisual-workspace.md?raw'
import levelGuide from './docs/level-guide.md?raw'
import regionEditorDevelopment from './docs/region-editor-development.md?raw'
import progressFlowModel from './docs/progress-flow-model.md?raw'
import progressNodeGraph from './docs/progress-node-graph.md?raw'
import progressDocument from './docs/progress-document.md?raw'
import progressDesign from './docs/progress-design.md?raw'
import ttsSpec from './docs/tts-spec.md?raw'
import ttsProviders from './docs/tts-providers.md?raw'
import skinLibrary from './docs/skin-library.md?raw'
import exportPak from './docs/export-pak.md?raw'
import about from './docs/about.md?raw'

/** 帮助条目 id；正文用 `[标题](#topic-id)` 互链 */
export type HelpTopicId =
  | 'script-resources'
  | 'javascript-language'
  | 'collaboration-guide'
  | 'collaboration-service'
  | 'agent-runtime'
  | 'node-editor'
  | 'collaboration-programming'
  | 'browser-cache'
  | 'activity-list'
  | 'ide-chrome'
  | 'welcome'
  | 'docs'
  | 'hanshu-syntax'
  | 'char-syntax'
  | 'hsc-machine'
  | 'hsc-machine-framework'
  | 'kit-guide'
  | 'actor-guide'
  | 'reputation-guide'
  | 'shop-guide'
  | 'kit-expr'
  | 'kit-runtime'
  | 'entity-guide'
  | 'item-guide'
  | 'tnbt-json'
  | 'game-dev-server'
  | 'gameplay-workspace'
  | 'audiovisual-workspace'
  | 'level-guide'
  | 'region-editor-development'
  | 'progress-flow-model'
  | 'progress-node-graph'
  | 'progress-document'
  | 'progress-design'
  | 'tts-spec'
  | 'tts-providers'
  | 'skin-library'
  | 'export-pak'
  | 'resource-organization'
  | 'explorer-shell'
  | 'panel-layout'
  | 'about'

/** 受众：导航全部展示；文档索引用文案区分 */
export type HelpAudience = 'user' | 'dev' | 'both' | 'draft'

export type HelpTopic = {
  id: HelpTopicId
  title: string
  group: string
  audience: HelpAudience
  /** 文档索引页里是否列出 */
  inDocs: boolean
  /** Markdown 正文；`[标题](#topic-id)` 链接跳转到其它条目 */
  body: string
}

export const HELP_TOPICS: HelpTopic[] = [
  {id:'resource-organization',title:'资源分类与共享组织',group:'开始',audience:'both',inDocs:true,body:resourceOrganization},
  {id:'explorer-shell',title:'通用资源管理器底座',group:'开始',audience:'dev',inDocs:true,body:explorerShell},
  {id:'panel-layout',title:'面板与布局',group:'开始',audience:'dev',inDocs:true,body:panelLayout},
  {id:'node-editor',title:'通用节点编辑器接入规范',group:'开始',audience:'dev',inDocs:true,body:nodeEditor},
  { id:'collaboration-guide',title:'连接与协作',group:'开始',audience:'user',inDocs:true,body:collaborationGuide },
  { id:'collaboration-service',title:'工程服务与多人协作',group:'开始',audience:'both',inDocs:true,body:collaborationService },
  { id:'agent-runtime',title:'Agent 运行时',group:'开始',audience:'dev',inDocs:true,body:agentRuntime },
  { id:'collaboration-programming',title:'多人协作编程指南',group:'开始',audience:'dev',inDocs:true,body:collaborationProgramming },
  { id:'browser-cache',title:'WebUI 浏览器缓存',group:'开始',audience:'both',inDocs:true,body:browserCache },
  { id:'activity-list',title:'IDE 活动列表',group:'开始',audience:'both',inDocs:true,body:activityList },
  { id:'ide-chrome',title:'IDE 壳：菜单栏与状态栏',group:'开始',audience:'dev',inDocs:true,body:ideChrome },
  { id: 'welcome', title: '欢迎', group: '开始', audience: 'user', inDocs: false, body: welcome },
  { id: 'docs', title: '文档索引', group: '开始', audience: 'both', inDocs: false, body: docs },
  {
    id: 'hanshu-syntax',
    title: '.hs 语法说明',
    group: '剧本',
    audience: 'both',
    inDocs: true,
    body: hanshuSyntax,
  },
  {
    id: 'char-syntax',
    title: '.char 角色卡语法',
    group: '剧本',
    audience: 'both',
    inDocs: true,
    body: charSyntax,
  },
  {
    id: 'hsc-machine',
    title: '抽象汉书自动机',
    group: '剧本',
    audience: 'dev',
    inDocs: true,
    body: hscMachine,
  },
  {
    id: 'hsc-machine-framework',
    title: 'HSC 机器实现框架',
    group: '剧本',
    audience: 'dev',
    inDocs: true,
    body: hscMachineFramework,
  },
  { id: 'actor-guide', title: '演员模板与脚本（.actor）', group: '游戏性', audience: 'user', inDocs: true, body: actorGuide },
  { id: 'reputation-guide', title: '声誉阵营（.rep）', group: '游戏性', audience: 'user', inDocs: true, body: reputationGuide },
  {
    id: 'shop-guide', title: '商店模板（.shop）', group: '游戏性', audience: 'user', inDocs: true, body: shopGuide,
  },
  {
    id: 'kit-guide',
    title: '礼包：超参数与修饰器',
    group: '礼包',
    audience: 'user',
    inDocs: true,
    body: kitGuide,
  },
  {
    id: 'kit-expr',
    title: '表达式标准 V1',
    group: '礼包',
    audience: 'dev',
    inDocs: true,
    body: kitExpr,
  },
  {
    id: 'kit-runtime',
    title: '引擎发放契约',
    group: '礼包',
    audience: 'dev',
    inDocs: true,
    body: kitRuntime,
  },
  {
    id: 'tnbt-json',
    title: 'TNBT JSON 规范',
    group: '进度',
    audience: 'dev',
    inDocs: true,
    body: tnbtJson,
  },
  {
    id: 'item-guide',
    title: '物品库：.item 与 .itemstack',
    group: '进度',
    audience: 'both',
    inDocs: true,
    body: itemGuide,
  },
  {id:'javascript-language',title:'JavaScript 编辑器与语言服务',group:'进度',audience:'both',inDocs:true,body:javascriptLanguage},
  {id:'script-resources',title:'脚本资源：分类、内置与模板',group:'进度',audience:'both',inDocs:true,body:scriptResources},
  {
    id: 'entity-guide',
    title: '实体库：模板与串流预览',
    group: '进度',
    audience: 'both',
    inDocs: true,
    body: entityGuide,
  },
  {
    id: 'game-dev-server',
    title: '游戏开发服务器',
    group: '进度',
    audience: 'dev',
    inDocs: true,
    body: gameDevServer,
  },
  {
    id: 'gameplay-workspace',
    title: '游戏性工作区',
    group: '进度',
    audience: 'both',
    inDocs: true,
    body: gameplayWorkspace,
  },
  {
    id: 'audiovisual-workspace',
    title: '视听效果工作区',
    group: '视听效果',
    audience: 'both',
    inDocs: true,
    body: audiovisualWorkspace,
  },
  {
    id: 'level-guide',
    title: '地图模板与导航',
    group: '地图',
    audience: 'both',
    inDocs: true,
    body: levelGuide,
  },
  {
    id: 'region-editor-development',
    title: '区域编辑器开发与验收',
    group: '地图',
    audience: 'dev',
    inDocs: true,
    body: regionEditorDevelopment,
  },
  {
    id: 'progress-flow-model',
    title: '进度流程模型',
    group: '进度',
    audience: 'dev',
    inDocs: true,
    body: progressFlowModel,
  },
  {
    id: 'progress-node-graph',
    title: '多进度节点图：节点、端口与信号',
    group: '进度',
    audience: 'dev',
    inDocs: true,
    body: progressNodeGraph,
  },
  {
    id: 'progress-document',
    title: '任务文档与表单',
    group: '进度',
    audience: 'both',
    inDocs: true,
    body: progressDocument,
  },
  {
    id: 'progress-design',
    title: '进度：任务与委托',
    group: '进度',
    audience: 'draft',
    inDocs: true,
    body: progressDesign,
  },
  {
    id: 'tts-spec',
    title: '配音：服务与方案规范',
    group: '配音',
    audience: 'dev',
    inDocs: true,
    body: ttsSpec,
  },
  {
    id: 'tts-providers',
    title: '配音：供应商与实现',
    group: '配音',
    audience: 'dev',
    inDocs: true,
    body: ttsProviders,
  },
  {
    id: 'skin-library',
    title: '皮肤库',
    group: '皮肤',
    audience: 'both',
    inDocs: true,
    body: skinLibrary,
  },
  {
    id: 'export-pak',
    title: '导出 PAK',
    group: '导出',
    audience: 'dev',
    inDocs: true,
    body: exportPak,
  },
  { id: 'about', title: '关于汉书', group: '关于', audience: 'user', inDocs: false, body: about },
]

export function isHelpTopicId(id: string): id is HelpTopicId {
  return HELP_TOPICS.some((topic) => topic.id === id)
}

export function helpTopic(id: HelpTopicId): HelpTopic {
  const topic = HELP_TOPICS.find((item) => item.id === id)
  if (!topic) throw new Error(`未知帮助条目：${id}`)
  return topic
}

export function docsTopics(): HelpTopic[] {
  return HELP_TOPICS.filter((topic) => topic.inDocs)
}

export function helpGroups(): { group: string; topics: HelpTopic[] }[] {
  const groups: { group: string; topics: HelpTopic[] }[] = []
  for (const topic of HELP_TOPICS) {
    const last = groups[groups.length - 1]
    if (last?.group === topic.group) last.topics.push(topic)
    else groups.push({ group: topic.group, topics: [topic] })
  }
  return groups
}

/** 按标题／分组／id／正文做不区分大小写的子串搜索；空查询返回空数组。 */
export function searchHelpTopics(query: string): HelpTopic[] {
  const needle = query.trim().toLowerCase()
  if (!needle) return []
  return HELP_TOPICS.filter((topic) =>
    topic.title.toLowerCase().includes(needle) ||
    topic.group.toLowerCase().includes(needle) ||
    topic.id.toLowerCase().includes(needle) ||
    topic.body.toLowerCase().includes(needle),
  )
}

/** 从正文截一段包含关键词的摘要，供搜索结果预览。 */
export function helpSearchSnippet(body: string, query: string, radius = 36): string | null {
  const needle = query.trim().toLowerCase()
  if (!needle) return null
  const haystack = body.toLowerCase()
  const index = haystack.indexOf(needle)
  if (index < 0) return null
  const start = Math.max(0, index - radius)
  const end = Math.min(body.length, index + needle.length + radius)
  let snippet = body.slice(start, end).replace(/\s+/g, ' ').trim()
  if (start > 0) snippet = `…${snippet}`
  if (end < body.length) snippet = `${snippet}…`
  return snippet
}
