/**
 * 纯逻辑自检：不启动 DSH、不进浏览器，直接在 Node 里跑投影逻辑。
 *
 * 为什么必须有这个脚本：`scripts/build.mjs` 只转译不做类型检查，
 * `scripts/typecheck.mjs` 只抓「名字写错」；而**口径**（什么算技能、名字从哪取、
 * 手势怎么认、同名怎么合并、账本会不会丢）是老板真机上判断对错的唯一依据，
 * 必须有无需真机的断言兜住。
 *
 * 0.3.0 起口径变了两处，脚本跟着改：
 * 1. 手势（用户手打 `/技能名`）**只认** user / steering 节点上的 `data.skillNames`
 *    —— 那是宿主 `SkillNameProjector` 挂上去的「真的注入过」名单。文本里有 `/dsh-doc`
 *    但节点没名单，一律不显示。原来扫文本的 `skillsInText` 已随新版下线，本脚本
 *    不再导入、不再断言它。
 * 2. 结果改成**账本**记在内存里，锚点是 `snapshot.nodes` 这个对象：同一个 nodes
 *    对象算同一个会话，只增不减；不同 nodes 对象互不相干。所以下面凡是「同一会话
 *    的两份快照」，都必须**复用同一个 nodes 对象**，只换它内部返回的节点。
 *
 * 做法：用 TypeScript 编译器把 `src/client/projection.ts` 转成 CommonJS 跑起来，
 * 只调导出的纯函数 —— 组件一个都不渲染。
 */
import { readFileSync } from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

/**
 * 把可能是文件路径的候选转成 ESM 能 import 的 URL。
 *
 * Windows 上裸盘符路径（`D:\…\typescript.js`）直接丢给 `import()` 会报
 * 「Received protocol 'd:'」，所以这里先归一成 `file://` URL。
 * @param {unknown} value - 候选来源（URL / 裸路径 / 包名）。
 * @returns {unknown} 可交给 import 的来源；非路径原样返回。
 */
function asImportSpecifier(value) {
  if (typeof value !== 'string' || value === '') return value
  if (value.startsWith('file:') || value.startsWith('node:')) return value
  // 只转「看起来是路径」的：盘符开头、/ 或 . 开头、含反斜杠；包名不动。
  if (/^[A-Za-z]:[\\/]/u.test(value) || value.startsWith('/') || value.startsWith('.') || value.includes('\\')) {
    return pathToFileURL(path.resolve(value)).href
  }
  return value
}

/** TypeScript 不在本包 node_modules 里（见 build.mjs 同款回退）。 */
async function loadTypeScript() {
  const candidates = [
    asImportSpecifier(process.env.DSH_TS_PATH),
    pathToFileURL(path.join(ROOT, 'node_modules', 'typescript', 'lib', 'typescript.js')).href,
    'typescript',
  ].filter(specifier => typeof specifier === 'string' && specifier !== '')
  for (const specifier of candidates) {
    try {
      return (await import(specifier)).default ?? (await import(specifier))
    } catch {
      // 试下一个来源
    }
  }
  throw new Error('找不到 typescript；在本包目录跑 `npm i -D typescript`，或设置 DSH_TS_PATH 指向它的 lib/typescript.js')
}

let passed = 0
const failures = []

/**
 * 断言一条。
 * @param {string} label - 断言名。
 * @param {unknown} actual - 实际值。
 * @param {unknown} expected - 期望值（按 JSON 深比较）。
 */
function check(label, actual, expected) {
  const a = JSON.stringify(actual)
  const e = JSON.stringify(expected)
  if (a === e) {
    passed += 1
    console.log(`✓ ${label}`)
    return
  }
  failures.push(`${label}\n  期望: ${e}\n  实际: ${a}`)
  console.log(`✗ ${label}`)
}

const ts = await loadTypeScript()

/**
 * 把 TS 源转成 CommonJS 文本。
 * @param {string} file - 绝对路径。
 * @returns {string} 转译结果。
 */
function transpileTs(file) {
  const source = readFileSync(file, 'utf8')
  const emitted = ts.transpileModule(source, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
      verbatimModuleSyntax: false,
      isolatedModules: true,
      esModuleInterop: true,
      allowImportingTsExtensions: true,
      skipLibCheck: true,
    },
    fileName: path.basename(file),
  })
  const diagnostics = emitted.diagnostics ?? []
  if (diagnostics.length > 0) {
    throw new Error(ts.flattenDiagnosticMessageText(diagnostics[0].messageText, ' '))
  }
  return emitted.outputText
}

/**
 * 载入一个源模块（相对导入递归，其余一律 stub）。
 * @param {string} file - 绝对路径。
 * @returns {Record<string, unknown>} 导出面。
 */
const moduleCache = new Map()
function loadModule(file) {
  const cached = moduleCache.get(file)
  if (cached !== undefined) return cached
  const code = transpileTs(file)
  const module = { exports: {} }
  moduleCache.set(file, module.exports)
  const localRequire = (id) => {
    if (id.startsWith('./') || id.startsWith('../')) {
      return loadModule(path.resolve(path.dirname(file), id))
    }
    if (id === 'react') return {}
    if (id === 'react/jsx-runtime') return { jsx: () => null, jsxs: () => null, Fragment: null }
    throw new Error(`model-check: 未预期的 require("${id}")`)
  }
  new Function('require', 'module', 'exports', code)(localRequire, module, module.exports)
  moduleCache.set(file, module.exports)
  return module.exports
}

const projection = loadModule(path.join(ROOT, 'src', 'client', 'projection.ts'))
const {
  SKILL_TOOL, isSkillTool, skillNameFromArgs,
  viewOf, collectTurnSkills, turnCountsOf, keyOf, parseKey,
  runningTurnOf, sessionViewOf, sessionKeyOf, parseSessionKey,
  liveKeyOf, turnNumberOf,
} = projection

/* ------------------------------ 快照工厂 ------------------------------ */

/**
 * 造一个「已落地」的工具调用节点：名字在 `root.call.argsRaw` 里。
 * @param {string} name - 技能名。
 * @param {Record<string, unknown>} [extra] - 额外的 root 字段（如 callId）。
 */
function skillCallNode(name, extra = {}) {
  return {
    kind: 'tool-call',
    data: {
      root: {
        kind: 'tool-result',
        name: 'skill',
        ...extra,
        call: { name: 'skill', argsRaw: JSON.stringify({ name }) },
      },
    },
  }
}

/**
 * 造一个「一轮只有一个技能调用节点」的最小会话。
 *
 * 场景：验证「已落地 / 执行中」两种工具调用形态；每调一次都新建 nodes 对象，
 * 也就是每次都开一个新会话。
 * @param {Record<string, unknown>} root - `data.root` 的内容。
 */
function singleToolSnapshot(root) {
  return {
    locations: { getTurn: () => ['t1'] },
    nodes: { get: (key) => (key === 't1' ? { kind: 'tool-call', data: { root } } : undefined) },
    legacy: null,
    timeline: { turnOrder: [1] },
  }
}

/**
 * 造一个「一轮只加载了一个技能、其余啥也没有」的最小会话。
 *
 * 场景：验证会话隔离与增量幂等 —— 每调一次都新建 nodes 对象，等于开一个新会话，
 * 所以多次调用之间不会串账。
 * @param {string} name - 技能名。
 */
function oneSkillSnapshot(name) {
  const nodes = new Map([['t1', skillCallNode(name)]])
  return {
    locations: { getTurn: () => ['t1'] },
    nodes: { get: (key) => nodes.get(key) },
    legacy: null,
    timeline: { turnOrder: [1] },
  }
}

/**
 * 造一个「已完成的第 3 轮」：用户手势 /jianhao-travel-planner、模型加载 ppt-master 与
 * dsh-doc，中间夹一个普通 pwsh 调用，末尾还有一个只到 preparing、参数未到的技能调用。
 *
 * 场景：一轮里三种来源混在一起时的排序与过滤口径。
 */
function settledSnapshot() {
  const nodes = new Map([
    ['u3', {
      kind: 'user',
      data: {
        skillNames: ['jianhao-travel-planner'],
        content: [{ type: 'text', text: '先 /jianhao-travel-planner 再动手' }],
      },
    }],
    ['a3', {
      kind: 'assistant-step',
      data: {
        blocks: [
          { kind: 'text', text: '好的' },
          { kind: 'tool-call', callId: 'r1', name: 'skill', argsRaw: '{"name":"ppt-master"}' },
        ],
      },
    }],
    ['t3a', { kind: 'tool-call', data: { root: { kind: 'tool-result', name: 'pwsh', call: { name: 'pwsh', argsRaw: '{"command":"ls"}' } } } }],
    ['t3b', skillCallNode('dsh-doc')],
    ['t3c', { kind: 'tool-call', data: { root: { phase: 'preparing', name: 'skill' } } }],
  ])
  return {
    locations: { getTurn: (turn) => (turn === 3 ? ['u3', 'a3', 't3a', 't3b', 't3c'] : []) },
    nodes: { get: (key) => nodes.get(key) },
    legacy: { partial: null, runningCalls: [], turnTimings: new Map() },
    timeline: { turnOrder: [3] },
  }
}

/**
 * 造一个「用户打了一句 /dsh-doc，但节点上有没有 skillNames 由参数决定」的会话。
 *
 * 场景：本次改造的核心口径 —— 同一句文本，宿主给了名单才算技能，没给就不算。
 * @param {unknown} skillNames - 节点 `data.skillNames`；undefined 表示宿主没挂名单。
 */
function gestureSnapshot(skillNames) {
  const nodes = new Map([
    ['u1', {
      kind: 'user',
      data: {
        skillNames,
        content: [{ type: 'text', text: '/dsh-doc 帮我查' }],
      },
    }],
  ])
  return {
    locations: { getTurn: () => ['u1'] },
    nodes: { get: (key) => nodes.get(key) },
    legacy: null,
    timeline: { turnOrder: [1] },
  }
}

/**
 * 造一个「参数分两步到」的会话：先只有 preparing（没有 argsRaw），之后同一会话的
 * 下一份快照里**节点换了对象**、参数到了。
 *
 * 场景：守住「参数到达立即刷新」—— 两次拿的是同一个 nodes 对象（同一会话），
 * 所以刷新靠的是节点引用变化，而不是换会话重算。
 */
function paramArrival() {
  const state = {
    node: { kind: 'tool-call', data: { root: { phase: 'preparing', name: 'skill' } } },
  }
  const nodes = { get: (key) => (key === 't7' ? state.node : undefined) }
  const snapshot = {
    locations: { getTurn: (turn) => (turn === 7 ? ['t7'] : []) },
    nodes,
    legacy: { turnTimings: new Map([[7, { startTime: 1 }]]) },
    timeline: { turnOrder: [7] },
  }
  return { snapshot, state }
}

/**
 * 造一个「同一次调用被两份数据各说一遍」的会话：assistant-step 的 blocks 里有，
 * 落地的 tool-call 节点里也有，两边 callId 相同。
 *
 * 场景：去重 —— 一次调用只能算一次，否则胶囊后面会显示 ×2。
 */
function doubledCallSnapshot() {
  return {
    locations: { getTurn: () => ['a21', 't21'] },
    nodes: {
      get: (key) => (key === 'a21'
        ? { kind: 'assistant-step', data: { blocks: [{ kind: 'tool-call', callId: 'c21', name: 'skill', argsRaw: '{"name":"dsh-doc"}' }] } }
        : skillCallNode('dsh-doc', { callId: 'c21' })),
    },
    legacy: null,
    timeline: { turnOrder: [21] },
  }
}

/**
 * 造一个「用户手势点名叫 dsh-doc，模型自己也调了一次 dsh-doc」的会话。
 *
 * 场景：同名合并 —— 只算一次，且保留「你指定的」手势语义。
 */
function gesturePlusCallSnapshot() {
  return {
    locations: { getTurn: () => ['u22', 't22'] },
    nodes: {
      get: (key) => (key === 'u22'
        ? { kind: 'user', data: { skillNames: ['dsh-doc'], content: [{ type: 'text', text: '/dsh-doc 帮我' }] } }
        : skillCallNode('dsh-doc', { callId: 'c22' })),
    },
    legacy: null,
    timeline: { turnOrder: [22] },
  }
}

/**
 * 造一个「先能看见、后来被窗口裁掉」的会话。
 *
 * 场景：上下文压缩让节点滑出窗口（getTurn 返回空、nodes.get 返回 undefined）时，
 * 已经算出来的技能不许消失 —— 两次快照共用同一个 nodes 对象，只翻 `visible`。
 */
function clippingSnapshot() {
  const state = { visible: true }
  const nodes = {
    get: (key) => (state.visible && key === 't5' ? skillCallNode('dsh-doc') : undefined),
  }
  const snapshot = {
    locations: { getTurn: (turn) => (state.visible && turn === 5 ? ['t5'] : []) },
    nodes,
    legacy: null,
    timeline: { turnOrder: [5] },
  }
  return { snapshot, state }
}

/**
 * 造一个「第 9 轮正在跑」的会话：用户手势 /ppt-master，模型同时在加载 dsh-doc，
 * 计时表里有这一轮、但还没有结束时刻。
 *
 * 场景：输入框右侧的实时提示。
 */
function runningSnapshot() {
  return {
    locations: { getTurn: () => ['u9', 't9'] },
    nodes: {
      get: (key) => (key === 'u9'
        ? { kind: 'user', data: { skillNames: ['ppt-master'], content: [{ type: 'text', text: '/ppt-master 开始' }] } }
        : { kind: 'tool-call', data: { root: { phase: 'start', name: 'skill', argsRaw: '{"name":"dsh-doc"}' } } }),
    },
    legacy: {
      partial: null,
      runningCalls: [{ name: 'skill', argsRaw: '{"name":"dsh-doc"}' }],
      turnTimings: new Map([[9, { startTime: 5 }]]),
    },
    timeline: { turnOrder: [8, 9] },
  }
}

/**
 * 造一个「这一轮还没落成节点、只有流式半成品」的会话。
 *
 * 场景：assistant 正在流式写 skill 调用，节点树还没建好；`partial.turn` 决定这次
 * 半成品算不算本轮。
 * @param {number} partialTurn - partial 自称属于哪一轮。
 */
function partialOnlySnapshot(partialTurn) {
  return {
    locations: { getTurn: () => [] },
    nodes: { get: () => undefined },
    legacy: {
      partial: {
        turn: partialTurn,
        blocks: [{ kind: 'tool-call', callId: 'p1', name: 'skill', argsRaw: '{"name":"ppt-master"}' }],
      },
      runningCalls: [],
      turnTimings: new Map([[2, { startTime: 1 }]]),
    },
    timeline: { turnOrder: [2] },
  }
}

/**
 * 造一个两回合的会话：第 1 轮模型加载 dsh-doc；第 2 轮用户手势 /answer-me-with-html，
 * 外加模型又调了一次 dsh-doc 和一次 ppt-master。
 *
 * 场景：会话头部那排胶囊的累计、排序与编码。
 */
function sessionSnapshot() {
  const nodes = new Map([
    ['t1', skillCallNode('dsh-doc')],
    ['u2', {
      kind: 'user',
      data: {
        skillNames: ['answer-me-with-html'],
        content: [{ type: 'text', text: '/answer-me-with-html 顺便' }],
      },
    }],
    ['t2', skillCallNode('dsh-doc')],
    ['t3', skillCallNode('ppt-master')],
  ])
  const turnKeys = { 1: ['t1'], 2: ['u2', 't2', 't3'] }
  return {
    timeline: { turnOrder: [1, 2] },
    locations: { getTurn: (turn) => turnKeys[turn] ?? [] },
    nodes: { get: (key) => nodes.get(key) },
    legacy: null,
  }
}

/* ------------------------------ 导出面 ------------------------------ */

const CONTRACT_EXPORTS = [
  'SKILL_TOOL', 'isSkillTool', 'skillNameFromArgs', 'viewOf', 'collectTurnSkills', 'turnCountsOf',
  'keyOf', 'parseKey', 'runningTurnOf', 'sessionViewOf', 'sessionKeyOf', 'parseSessionKey',
  'liveKeyOf', 'turnNumberOf', 'EMPTY_KEY',
]
check('导出面：15 个契约成员齐全、SKILL_TOOL 已定名、skillsInText 已下线', [
  CONTRACT_EXPORTS.filter(name => projection[name] === undefined),
  SKILL_TOOL,
  typeof projection.skillsInText,
], [[], 'skill', 'undefined'])

/* ------------------------------ 工具名判定 ------------------------------ */

check('isSkillTool 认精确 skill', isSkillTool('skill'), true)
check('isSkillTool 认命名空间前缀', isSkillTool('mcp__x__skill'), true)
check('isSkillTool 不认复数 skills', isSkillTool('skills'), false)
check('isSkillTool 空值与非字符串安全', [isSkillTool(undefined), isSkillTool(''), isSkillTool(42)], [false, false, false])

/* ------------------------------ 参数解析 ------------------------------ */

check('参数解析：标准 JSON', skillNameFromArgs('{"name":"humanizer-zh"}'), 'humanizer-zh')
check('参数解析：已是对象', skillNameFromArgs({ name: 'dsh-doc' }), 'dsh-doc')
check('参数解析：流式未闭合走正则兜', skillNameFromArgs('{"name":"ppt-master"'), 'ppt-master')
check('参数解析：名字被截断或空值取不到', [
  skillNameFromArgs('{"name":"ab'),
  skillNameFromArgs(''),
  skillNameFromArgs(null),
], ['', '', ''])

/* ------------------------------ 本轮投影基础 ------------------------------ */

const settled = settledSnapshot()
check('本轮技能：手势在前、普通工具被剔除、preparing 没名字不算', keyOf(settled, 3), '/jianhao-travel-planner|ppt-master|dsh-doc')
check('本轮技能：没有这一轮得到空串', keyOf(settled, 7), '')
check('本轮技能：null 快照与非法回合号都安全', [keyOf(null, 3), keyOf(settled, Number.NaN)], ['', ''])

/* ------------------------------ 手势只认 skillNames ------------------------------ */

check('手势：节点有 skillNames 才显示，且带 / 记号', keyOf(gestureSnapshot(['dsh-doc']), 1), '/dsh-doc')
check('手势：文本里有 /dsh-doc 但节点没名单 → 不显示', keyOf(gestureSnapshot(undefined), 1), '')
check('手势：名单里混非字符串时安全跳过', keyOf(gestureSnapshot(['dsh-doc', 42, null, '']), 1), '/dsh-doc')

const steeringGesture = {
  locations: { getTurn: () => ['s1'] },
  nodes: { get: () => ({ kind: 'steering', data: { skillNames: ['ppt-master'] } }) },
  legacy: null,
  timeline: { turnOrder: [1] },
}
check('手势：steering 节点上的 skillNames 同样算', keyOf(steeringGesture, 1), '/ppt-master')

/* ------------------------------ 模型调用 ------------------------------ */

check('模型调用：已落地读 call.argsRaw、执行中读顶层 argsRaw', [
  keyOf(singleToolSnapshot({ kind: 'tool-result', name: 'skill', call: { name: 'skill', argsRaw: '{"name":"dsh-doc"}' } }), 1),
  keyOf(singleToolSnapshot({ phase: 'start', name: 'skill', argsRaw: '{"name":"ppt-master"}' }), 1),
], ['dsh-doc', 'ppt-master'])

const param = paramArrival()
check('模型调用：只有 preparing、参数没到 → 先不显示', keyOf(param.snapshot, 7), '')
param.state.node = { kind: 'tool-call', data: { root: { phase: 'start', name: 'skill', argsRaw: '{"name":"humanizer-zh"}' } } }
check('模型调用：同一 nodes 对象下参数到达 → 立即显示', keyOf(param.snapshot, 7), 'humanizer-zh')

/* ------------------------------ PTC 嵌套子调用（智能体模式） ------------------------------ */

const ptcSettled = singleToolSnapshot({
  kind: 'tool-result', callId: 'root1', name: 'run_code',
  call: { name: 'run_code', argsRaw: '{"code":"tools.skill({ name: \\"dsh-doc\\" })"}' },
  subCalls: [
    {
      kind: 'tool-result', callId: 'root1:ptc:1', parentCallId: 'root1', name: 'skill',
      call: { name: 'skill', argsRaw: '{"name":"dsh-doc"}' }, subCalls: [],
    },
    {
      kind: 'tool-result', callId: 'root1:ptc:2', parentCallId: 'root1', name: 'read',
      call: { name: 'read', argsRaw: '{"path":"README.md"}' }, subCalls: [],
    },
  ],
})
check('智能体模式：run_code 子调用里的已落地 skill 认得', keyOf(ptcSettled, 1), 'dsh-doc')

const ptcRunning = singleToolSnapshot({
  phase: 'start', callId: 'root2', name: 'run_code', argsRaw: '{"code":"await tools.skill({ name: \\"ppt-master\\" })"}',
  subCalls: [
    {
      phase: 'start', callId: 'root2:ptc:1', parentCallId: 'root2', name: 'skill',
      argsRaw: '{"name":"ppt-master"}', subCalls: [],
    },
  ],
})
check('智能体模式：run_code 执行中的 skill 子调用认得', keyOf(ptcRunning, 1), 'ppt-master')

const ptcDeep = singleToolSnapshot({
  kind: 'tool-result', callId: 'root3', name: 'run_code',
  call: { name: 'run_code', argsRaw: '{"code":"..."}' },
  subCalls: [
    {
      kind: 'tool-result', callId: 'root3:ptc:1', parentCallId: 'root3', name: 'run_code',
      call: { name: 'run_code', argsRaw: '{"code":"..."}' },
      subCalls: [
        {
          kind: 'tool-result', callId: 'root3:ptc:1:ptc:1', parentCallId: 'root3:ptc:1', name: 'skill',
          call: { name: 'skill', argsRaw: '{"name":"domain_search"}' }, subCalls: [],
        },
      ],
    },
  ],
})
check('智能体模式：递归多层子调用也能找到 skill', keyOf(ptcDeep, 1), 'domain_search')

const ptcRepeat = singleToolSnapshot({
  kind: 'tool-result', callId: 'root4', name: 'run_code',
  call: { name: 'run_code', argsRaw: '{"code":"..."}' },
  subCalls: [
    {
      kind: 'tool-result', callId: 'root4:ptc:1', parentCallId: 'root4', name: 'skill',
      call: { name: 'skill', argsRaw: '{"name":"dsh-doc"}' }, subCalls: [],
    },
    {
      kind: 'tool-result', callId: 'root4:ptc:2', parentCallId: 'root4', name: 'skill',
      call: { name: 'skill', argsRaw: '{"name":"dsh-doc"}' }, subCalls: [],
    },
  ],
})
check('智能体模式：同轮同名两次子调用计数 ×2、末尾只留一条', [
  keyOf(ptcRepeat, 1), sessionViewOf(ptcRepeat, 's-ptc').totalCalls, sessionViewOf(ptcRepeat, 's-ptc').skills[0].count,
], ['dsh-doc', 2, 2])

const ptcIncremental = (() => {
  const state = {
    root: {
      kind: 'tool-result', callId: 'root5', name: 'run_code',
      call: { name: 'run_code', argsRaw: '{"code":"..."}' },
      subCalls: [
        {
          kind: 'tool-result', callId: 'root5:ptc:1', parentCallId: 'root5', name: 'skill',
          call: { name: 'skill', argsRaw: '{"name":"dsh-doc"}' }, subCalls: [],
        },
      ],
    },
  }
  const snapshot = {
    locations: { getTurn: () => ['t5'] },
    nodes: { get: (key) => (key === 't5' ? { kind: 'tool-call', data: { root: state.root } } : undefined) },
    timeline: { turnOrder: [1] },
  }
  return { snapshot, state }
})()
check('智能体模式：首份快照算出子调用技能', [keyOf(ptcIncremental.snapshot, 1), sessionViewOf(ptcIncremental.snapshot, 's-inc').totalCalls], ['dsh-doc', 1])
ptcIncremental.state.root = {
  kind: 'tool-result', callId: 'root5', name: 'run_code',
  call: { name: 'run_code', argsRaw: '{"code":"..."}' },
  subCalls: [
    {
      kind: 'tool-result', callId: 'root5:ptc:1', parentCallId: 'root5', name: 'skill',
      call: { name: 'skill', argsRaw: '{"name":"dsh-doc"}' }, subCalls: [],
    },
  ],
}
check('智能体模式：同一子调用换了节点对象重复折叠不重复计数', [
  keyOf(ptcIncremental.snapshot, 1), sessionViewOf(ptcIncremental.snapshot, 's-inc').totalCalls,
], ['dsh-doc', 1])

const cyclicRoot = {
  kind: 'tool-result', callId: 'root6', name: 'run_code',
  call: { name: 'run_code', argsRaw: '{"code":"..."}' }, subCalls: [],
}
cyclicRoot.subCalls.push(cyclicRoot)
check('智能体模式：畸形循环子调用不卡死也不误报', keyOf(singleToolSnapshot(cyclicRoot), 1), '')

/* ------------------------------ 去重与同名合并 ------------------------------ */

const doubled = doubledCallSnapshot()
check('同一调用在两处出现（块 + 节点）：只留一条且只算一次', [
  keyOf(doubled, 21),
  sessionViewOf(doubled, 's-dup').totalCalls,
], ['dsh-doc', 1])

const gesturePlusCall = gesturePlusCallSnapshot()
check('手势与模型调用同名：只算一次', sessionViewOf(gesturePlusCall, 's-gesture').totalCalls, 1)
check('手势与模型调用同名：保留「你指定的」标记', sessionViewOf(gesturePlusCall, 's-gesture').skills[0].gesture, true)

// 同一轮里同名调两次（不同 callId）：计数 ×2，但回答末尾那一排仍只留一条。
const twiceSameTurn = {
  timeline: { turnOrder: [31] },
  locations: { getTurn: () => ['s31a', 's31b'] },
  nodes: {
    get: key => (key === 's31a'
      ? skillCallNode('dsh-doc', { callId: 'c31a' })
      : key === 's31b' ? skillCallNode('dsh-doc', { callId: 'c31b' }) : undefined),
  },
  legacy: null,
}
check('同轮同名两次调用（不同 callId）：计数 ×2', sessionViewOf(twiceSameTurn, 's-twice').skills, [
  { name: 'dsh-doc', gesture: false, count: 2 },
])
check('同轮同名两次调用：回答末尾仍只留一条', keyOf(twiceSameTurn, 31), 'dsh-doc')

/* ------------------------------ 窗口裁剪不丢 ------------------------------ */

const clipping = clippingSnapshot()
check('裁剪：裁剪前先算出技能', keyOf(clipping.snapshot, 5), 'dsh-doc')
clipping.state.visible = false
check('裁剪：节点被裁掉后（同一 nodes 对象）技能串仍是原串', keyOf(clipping.snapshot, 5), 'dsh-doc')
check('裁剪：被裁掉后会话累计次数不少算', sessionViewOf(clipping.snapshot, 's-clip').totalCalls, 1)

/* ------------------------------ 会话隔离 ------------------------------ */

const sessionA = oneSkillSnapshot('dsh-doc')
const sessionB = oneSkillSnapshot('ppt-master')
check('会话隔离：两个会话的技能串互不污染', [keyOf(sessionA, 1), keyOf(sessionB, 1)], ['dsh-doc', 'ppt-master'])
check('会话隔离：两个会话的累计名单互不污染', [
  sessionViewOf(sessionA, 'sa').skills.map(stat => stat.name),
  sessionViewOf(sessionB, 'sb').skills.map(stat => stat.name),
], [['dsh-doc'], ['ppt-master']])

/* ------------------------------ 增量幂等 ------------------------------ */

const idempotent = oneSkillSnapshot('dsh-doc')
check('幂等：同一快照连调三次，技能串不变', [
  keyOf(idempotent, 1), keyOf(idempotent, 1), keyOf(idempotent, 1),
], ['dsh-doc', 'dsh-doc', 'dsh-doc'])
check('幂等：连调三次后总调用次数不涨', sessionViewOf(idempotent, 's-idem').totalCalls, 1)
check('引用稳定：账本没变时 viewOf 返回同一实例', viewOf(idempotent, 1) === viewOf(idempotent, 1), true)
check('兼容入口：collectTurnSkills 与 viewOf 同义', collectTurnSkills(idempotent, 1), viewOf(idempotent, 1))

/* ------------------------------ 整轮快速通道 ------------------------------ */

/**
 * 造一个「一轮的键数组引用稳定、随后内容变了」的会话。
 *
 * 场景：整轮快速通道（键数组引用 + 节点数 + 首尾节点对象都没变就跳过整轮扫描）
 * 不能吞掉更新。宿主内容变了会 touch 出新的键数组、节点也是新对象，这里照做。
 */
function stableTurnSnapshot() {
  const state = {
    keys: ['k1'],
    node: { kind: 'tool-call', data: { root: { phase: 'preparing', name: 'skill' } } },
  }
  const snapshot = {
    locations: { getTurn: () => state.keys },
    nodes: { get: (key) => (key === 'k1' ? state.node : undefined) },
    legacy: null,
    timeline: { turnOrder: [1] },
  }
  return { snapshot, state }
}
const stable = stableTurnSnapshot()
check('快速通道：preparing 首次扫描 → 空', keyOf(stable.snapshot, 1), '')
stable.state.keys = [...stable.state.keys]
stable.state.node = { kind: 'tool-call', data: { root: { phase: 'start', name: 'skill', argsRaw: '{"name":"dsh-doc"}' } } }
check('快速通道：整轮重扫后参数到达 → 显示 dsh-doc', keyOf(stable.snapshot, 1), 'dsh-doc')

/* ------------------------------ 实时提示 ------------------------------ */

const running = runningSnapshot()
check('实时：最新一轮未结束 → 有内容', liveKeyOf(running), '/ppt-master|dsh-doc')
const finished = { ...running, legacy: { ...running.legacy, turnTimings: new Map([[9, { startTime: 5, endTime: 9 }]]) } }
check('实时：回合已结束 → 空串（让位给回答末尾那排）', liveKeyOf(finished), '')
const noTimings = { ...running, legacy: { partial: null, runningCalls: [{ name: 'skill', argsRaw: '{"name":"dsh-doc"}' }] } }
check('实时：计时表缺失时按运行中调用兜底', runningTurnOf(noTimings), 9)
check('实时：null 快照与空回合顺序都安全', [liveKeyOf(null), liveKeyOf({ timeline: { turnOrder: [] } })], ['', ''])

/* ------------------------------ 0.4.1 时间线状态（无 legacy） ------------------------------ */

// 0.4.1 的 ChatSnapshot 不再有 legacy：轮次开闭看 timeline.turns 的 TurnLocation.status。
// 同时这里用智能体模式的真实形状：根 run_code 下面挂运行中的 skill 子调用。
const timelineOpen = {
  locations: { getTurn: () => ['t_open'] },
  nodes: {
    get: (key) => (key === 't_open'
      ? {
          kind: 'tool-call',
          data: {
            root: {
              phase: 'start', callId: 'root9', name: 'run_code', argsRaw: '{"code":"..."}',
              subCalls: [
                { phase: 'start', callId: 'root9:ptc:1', parentCallId: 'root9', name: 'skill', argsRaw: '{"name":"dsh-doc"}', subCalls: [] },
              ],
            },
          },
        }
      : undefined),
  },
  timeline: { turnOrder: [8, 9], turns: new Map([[9, { turn: 9, status: 'open' }]]) },
}
check('0.4.1 实时：timeline.turns 状态 open（无 legacy）→ 正在跑', runningTurnOf(timelineOpen), 9)
check('0.4.1 实时：运行中 PTC 子调用技能 → liveKeyOf 有内容', liveKeyOf(timelineOpen), 'dsh-doc')
const timelineClosed = {
  ...timelineOpen,
  timeline: { turnOrder: [8, 9], turns: new Map([[9, { turn: 9, status: 'closed' }]]) },
}
check('0.4.1 实时：回合 closed → 空串（让位给回答末尾那排）', liveKeyOf(timelineClosed), '')
const timelineUnknown = {
  ...timelineOpen,
  timeline: { turnOrder: [8, 9], turns: new Map([[9, { turn: 9, status: 'unknown' }]]) },
}
check('0.4.1 实时：状态 unknown 且无 legacy 兜底 → 不显示', runningTurnOf(timelineUnknown), null)

/* ------------------------------ 流式 partial 兜底 ------------------------------ */

check('流式兜底：节点还没落成也能从 partial 读到技能', keyOf(partialOnlySnapshot(2), 2), 'ppt-master')
check('流式兜底：partial 属于别的回合时不算', keyOf(partialOnlySnapshot(3), 2), '')

/* ------------------------------ 会话累计 ------------------------------ */

const session = sessionSnapshot()
const sessionAgg = sessionViewOf(session, 's1')
check('会话累计：总调用次数跨轮相加', sessionAgg.totalCalls, 4)
check('会话累计：最近用过的排最前', sessionAgg.skills.map(stat => stat.name), ['ppt-master', 'dsh-doc', 'answer-me-with-html'])
check('会话累计：同一技能跨轮累加成 ×2', sessionAgg.skills.map(stat => stat.count), [1, 2, 1])
check('会话累计：手势来源被记住', sessionAgg.skills.map(stat => stat.gesture), [false, false, true])
check('会话累计：选择器编码串格式不变', sessionKeyOf(session, 's1'), 'ppt-master*1|dsh-doc*2|/answer-me-with-html*1')
check('单轮账本：第 2 轮三个名字各一次', [...turnCountsOf(session, 2)].map(([name, stat]) => [name, stat.count]), [
  ['answer-me-with-html', 1],
  ['dsh-doc', 1],
  ['ppt-master', 1],
])

/* ------------------------------ 账本上限（TURN_LIMIT=5000） ------------------------------ */

// 5002 轮 > TURN_LIMIT：每建一条新回合记录都会淘汰最老的。这里连读两次，断言
// 口径稳定、不重复计数 —— 把「淘汰 + 首轮凭仍在的节点重新折回」这条路径走一遍。
const overLimit = (() => {
  const limitNodes = new Map()
  const limitKeys = new Map()
  for (let turn = 1; turn <= 5002; turn += 1) {
    const key = `k${turn}`
    limitKeys.set(turn, [key])
    limitNodes.set(key, skillCallNode(`s-${turn}`))
  }
  return {
    timeline: { turnOrder: Array.from({ length: 5002 }, (_, index) => index + 1) },
    locations: { getTurn: turn => limitKeys.get(turn) ?? [] },
    nodes: { get: key => limitNodes.get(key) },
    legacy: null,
  }
})()
const overFirst = sessionViewOf(overLimit, 's-limit')
const overSecond = sessionViewOf(overLimit, 's-limit')
check('账本上限：超过 TURN_LIMIT 后连读两次，总数、种数与最新项都不变', [
  overFirst.totalCalls, overFirst.skills.length, overFirst.skills[0].name,
  overSecond.totalCalls, overSecond.skills.length, overSecond.skills[0].name,
], [5002, 5002, 's-5002', 5002, 5002, 's-5002'])

/* ------------------------------ 边界与拆串 ------------------------------ */

check('边界：空会话与 null 快照都得到空串', [
  sessionKeyOf({ timeline: { turnOrder: [] } }, 's-empty'),
  sessionKeyOf(null, 's-null'),
], ['', ''])
check('拆串：会话串拆回技能项', parseSessionKey('ppt-master*1|dsh-doc*2|/answer-me-with-html*1'), {
  skills: [
    { name: 'ppt-master', gesture: false, count: 1 },
    { name: 'dsh-doc', gesture: false, count: 2 },
    { name: 'answer-me-with-html', gesture: true, count: 1 },
  ],
  totalCalls: 4,
})
check('拆串：本轮串拆回渲染项（手势带标记）', parseKey('/a|b'), [
  { name: 'a', gesture: true },
  { name: 'b', gesture: false },
])
check('拆串：空串与非字符串都得到空列表', [parseKey(''), parseKey(null)], [[], []])

/* ------------------------------ 座位参数 ------------------------------ */

check('座位参数：TurnLocation 取 .turn', turnNumberOf({ turn: 4 }), 4)
check('座位参数：数字直给也认', turnNumberOf(6), 6)
check('座位参数：垃圾值返回 null', [turnNumberOf({ turn: 'x' }), turnNumberOf(undefined)], [null, null])

/* ------------------------------ 产物契约（构建后才有意义） ------------------------------ */

const clientBundle = readFileSync(path.join(ROOT, 'lib', 'client.js'), 'utf8')
check('客户端产物走 loader 协议', clientBundle.includes('__ModuleLoader__.load'), true)
check('客户端产物按包名注册', clientBundle.includes('"dsh-skill-trail"'), true)
check('客户端产物挂了回答末尾座位', clientBundle.includes('conversation.chat.turnTail'), true)
check('客户端产物挂了输入框右侧座位', clientBundle.includes('conversation.input.right'), true)
check('客户端产物挂了会话头部座位', clientBundle.includes('conversation.session.header.actions'), true)
check('客户端产物引用了 react-dom（门户用）', clientBundle.includes('react-dom'), true)
check('客户端产物带作用域化样式', clientBundle.includes('trail_chip'), true)
check('客户端产物不含宿主路由痕迹', clientBundle.includes('/api/'), false)

const hostModule = await import(pathToFileURL(path.join(ROOT, 'lib', 'index.js')).href)
check('宿主产物导出 apply', typeof hostModule.apply, 'function')
check('宿主产物只有 apply 一个导出', Object.keys(hostModule).sort(), ['apply'])

console.log(`\n${failures.length === 0 ? '✓ 全部通过' : '✗ 有失败'}：${passed}/${passed + failures.length}`)
if (failures.length > 0) {
  console.error('\n' + failures.join('\n\n'))
  process.exit(1)
}
