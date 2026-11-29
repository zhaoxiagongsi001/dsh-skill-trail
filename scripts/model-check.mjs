/**
 * 纯逻辑自检：不启动 DSH、不进浏览器，直接在 Node 里跑投影逻辑。
 *
 * 为什么必须有这个脚本：`scripts/build.mjs` 只转译不做类型检查，
 * `scripts/typecheck.mjs` 只抓「名字写错」；而**口径**（什么算技能、名字从哪取、
 * 手势怎么认、同名怎么合并、缓存有没有命中）是老板真机上判断对错的唯一依据，
 * 必须有无需真机的断言兜住。
 *
 * 做法：用 TypeScript 编译器把 `src/client/projection.ts` 转成 CommonJS 跑起来，
 * 只调导出的纯函数 —— 组件一个都不渲染。
 */
import { readFileSync } from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

/** TypeScript 不在本包 node_modules 里（见 build.mjs 同款回退）。 */
async function loadTypeScript() {
  const candidates = [
    process.env.DSH_TS_PATH,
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

const {
  isSkillTool, skillNameFromArgs, skillsInText, collectTurnSkills,
  viewOf, keyOf, parseKey, runningTurnOf, liveKeyOf, turnNumberOf,
  turnCountsOf, sessionViewOf, sessionKeyOf, parseSessionKey,
} = loadModule(path.join(ROOT, 'src', 'client', 'projection.ts'))

/* ------------------------------ 代表快照 ------------------------------ */

/** 造一个「已完成的第 3 轮」：有手势、有普通工具、有技能、有只知道名字的调用。 */
function settledSnapshot() {
  const nodes = new Map([
    ['u3', { kind: 'user', data: { content: [{ type: 'text', text: '先 /jianhao-travel-planner 再动手' }] } }],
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
    ['t3b', { kind: 'tool-call', data: { root: { kind: 'tool-result', name: 'skill', call: { name: 'skill', argsRaw: '{"name":"dsh-doc"}' } } } }],
    ['t3c', { kind: 'tool-call', data: { root: { phase: 'preparing', name: 'skill' } } }],
  ])
  return {
    locations: { getTurn: (turn) => (turn === 3 ? ['u3', 'a3', 't3a', 't3b', 't3c'] : []) },
    nodes: { get: (key) => nodes.get(key) },
    legacy: { partial: null, runningCalls: [], turnTimings: new Map() },
    timeline: { turnOrder: [3] },
  }
}

/* ------------------------------ 基础判定 ------------------------------ */

check('isSkillTool 认精确 skill', isSkillTool('skill'), true)
check('isSkillTool 认命名空间前缀', isSkillTool('mcp__x__skill'), true)
check('isSkillTool 不认复数 skills', isSkillTool('skills'), false)
check('isSkillTool 不认 pwsh', isSkillTool('pwsh'), false)
check('isSkillTool 空值安全', isSkillTool(undefined), false)
check('isSkillTool 非字符串安全', isSkillTool(42), false)

check('参数解析：标准 JSON', skillNameFromArgs('{"name":"humanizer-zh"}'), 'humanizer-zh')
check('参数解析：已是对象', skillNameFromArgs({ name: 'dsh-doc' }), 'dsh-doc')
check('参数解析：流式未闭合走正则', skillNameFromArgs('{"name":"ppt-master"'), 'ppt-master')
check('参数解析：名字被截断取不到', skillNameFromArgs('{"name":"ab'), '')
check('参数解析：空参数', skillNameFromArgs(''), '')
check('参数解析：null 安全', skillNameFromArgs(null), '')

check('手势：一句话里两个', skillsInText('先 /dsh-doc 再 /ppt-master'), ['dsh-doc', 'ppt-master'])
check('手势：全角空格也认', skillsInText('用\u3000/ppt-master\u3000做'), ['ppt-master'])
check('手势：分数不算', skillsInText('占了 1/2 的量'), [])
check('手势：斜杠路径不算', skillsInText('看 /usr/local/bin 目录'), [])
check('手势：纯数字不算', skillsInText('排名 /2'), [])
check('手势：行首也算', skillsInText('/jianhao-travel-planner 出发'), ['jianhao-travel-planner'])
check('手势：重复只留一条', skillsInText('/dsh-doc 和 /dsh-doc'), ['dsh-doc'])
check('手势：没有斜杠直接短路', skillsInText('普通一句话'), [])

/* ------------------------------ 主投影 ------------------------------ */

const settled = settledSnapshot()
check('本轮技能：手势在前、普通工具被剔除、preparing 没名字不算', keyOf(settled, 3), '/jianhao-travel-planner|ppt-master|dsh-doc')
check('本轮技能：空回合得到空串', keyOf(settled, 7), '')
check('本轮技能：null 快照安全', keyOf(null, 3), '')
check('本轮技能：非法回合号安全', keyOf(settled, Number.NaN), '')

const dedupSnapshot = {
  locations: { getTurn: () => ['u1', 't1'] },
  nodes: {
    get: (key) => (key === 'u1'
      ? { kind: 'user', data: { content: [{ type: 'text', text: '/dsh-doc 帮我查' }] } }
      : { kind: 'tool-call', data: { root: { kind: 'tool-result', name: 'skill', call: { name: 'skill', argsRaw: '{"name":"dsh-doc"}' } } } }),
  },
  legacy: null,
  timeline: { turnOrder: [1] },
}
check('同名去重：手势与工具调用只留一条，且保留手势记号', keyOf(dedupSnapshot, 1), '/dsh-doc')

const toolOnly = {
  locations: { getTurn: () => ['t1'] },
  nodes: { get: () => ({ kind: 'tool-call', data: { root: { phase: 'start', name: 'skill', argsRaw: '{"name":"ppt-master"}' } } }) },
  legacy: null,
  timeline: { turnOrder: [1] },
}
check('执行中的调用（phase=start）能取到名字', keyOf(toolOnly, 1), 'ppt-master')

const windowedOut = {
  locations: { getTurn: () => ['w9'] },
  nodes: { get: () => ({ kind: 'tool-call', data: { root: { kind: 'tool-result', name: 'skill', call: null } } }) },
  legacy: null,
  timeline: { turnOrder: [9] },
}
check('没见过的回合里调用头缺失 → 不显示假名字', keyOf(windowedOut, 9), '')

/* ------------------------------ 记忆（压缩后统计不变少） ------------------------------ */

const rememberedFirst = {
  locations: { getTurn: () => ['u5', 't5'] },
  nodes: {
    get: (key) => (key === 'u5'
      ? { kind: 'user', data: { content: [{ type: 'text', text: 'hi' }] } }
      : { kind: 'tool-call', anchorSeq: 5, data: { root: { kind: 'tool-result', name: 'skill', call: { name: 'skill', argsRaw: '{"name":"dsh-doc"}' } } } }),
  },
  legacy: null,
  timeline: { turnOrder: [5] },
}
check('记忆：这一轮先算出技能', keyOf(rememberedFirst, 5), 'dsh-doc')

const rememberedLater = {
  locations: { getTurn: () => ['u5', 't5'] },
  nodes: {
    get: (key) => (key === 'u5'
      ? { kind: 'user', data: { content: [{ type: 'text', text: 'hi' }] } }
      : { kind: 'tool-call', anchorSeq: 5, data: { root: { kind: 'tool-result', name: 'skill', call: null } } }),
  },
  legacy: null,
  timeline: { turnOrder: [5] },
}
check('记忆：调用头被裁后仍显示历史（统计不变少）', keyOf(rememberedLater, 5), 'dsh-doc')

/* ------------------------------ 去重：同一调用两份数据（×2 修复） ------------------------------ */

const doubledCall = {
  locations: { getTurn: () => ['a21', 't21'] },
  nodes: {
    get: (key) => (key === 'a21'
      ? { kind: 'assistant-step', data: { blocks: [{ kind: 'tool-call', callId: 'c21', name: 'skill', argsRaw: '{"name":"dsh-doc"}' }] } }
      : { kind: 'tool-call', data: { root: { kind: 'tool-result', name: 'skill', callId: 'c21', call: { name: 'skill', argsRaw: '{"name":"dsh-doc"}' } } } }),
  },
  legacy: null,
  timeline: { turnOrder: [21] },
}
check('同一调用两处出现：只留一条', keyOf(doubledCall, 21), 'dsh-doc')
check('同一调用两处出现：次数是 1 不是 2', sessionViewOf(doubledCall, 's-dup').totalCalls, 1)

const gesturePlusCall = {
  locations: { getTurn: () => ['u22', 't22'] },
  nodes: {
    get: (key) => (key === 'u22'
      ? { kind: 'user', data: { content: [{ type: 'text', text: '/dsh-doc 帮我' }] } }
      : { kind: 'tool-call', data: { root: { kind: 'tool-result', name: 'skill', callId: 'c22', call: { name: 'skill', argsRaw: '{"name":"dsh-doc"}' } } } }),
  },
  legacy: null,
  timeline: { turnOrder: [22] },
}
check('手打 + 模型调用同名：只算一次', sessionViewOf(gesturePlusCall, 's-gesture').totalCalls, 1)
check('手打 + 模型调用同名：保留「你指定的」标记', sessionViewOf(gesturePlusCall, 's-gesture').skills[0].gesture, true)

/* ------------------------------ 指纹：参数到达立即刷新（A） ------------------------------ */

const paramPending = {
  timeline: { turnOrder: [7], turns: new Map() },
  locations: { getTurn: () => ['u7', 't7'] },
  nodes: {
    get: (key) => (key === 'u7'
      ? { kind: 'user', anchorSeq: 1, data: { content: [{ type: 'text', text: '帮我查' }] } }
      : { kind: 'tool-call', anchorSeq: 7, data: { root: { phase: 'preparing', name: 'skill' } } }),
  },
  legacy: { turnTimings: new Map([[7, { startTime: 1 }]]) },
}
const paramArrived = {
  ...paramPending,
  nodes: {
    get: (key) => (key === 'u7'
      ? { kind: 'user', anchorSeq: 1, data: { content: [{ type: 'text', text: '帮我查' }] } }
      : { kind: 'tool-call', anchorSeq: 7, data: { root: { phase: 'start', name: 'skill', argsRaw: '{"name":"humanizer-zh"}' } } }),
  },
}
check('参数未到：会话统计为空', sessionKeyOf(paramPending, 's-param'), '')
check('参数到达：节点数没变，会话统计立即刷新', sessionKeyOf(paramArrived, 's-param'), 'humanizer-zh*1')

/* ------------------------------ 手势：中文紧邻（D） ------------------------------ */

check('手势：后面紧跟中文也认', skillsInText('/ppt-master做PPT'), ['ppt-master'])
check('手势：斜杠路径仍不误认', skillsInText('/usr/local/bin'), [])
check('手势：中文标点收尾也认', skillsInText('/ppt-master，然后'), ['ppt-master'])

const partialSnapshot = {
  locations: { getTurn: () => [] },
  nodes: { get: () => undefined },
  legacy: {
    partial: { turn: 2, blocks: [{ kind: 'tool-call', callId: 'x', name: 'skill', argsRaw: '{"name":"ppt-master"}' }] },
    runningCalls: [],
    turnTimings: new Map([[2, { startTime: 1 }]]),
  },
  timeline: { turnOrder: [2] },
}
check('流式 partial 兜底：还没落成节点也能看到', keyOf(partialSnapshot, 2), 'ppt-master')

/* ------------------------------ 缓存 ------------------------------ */

check('缓存：同一快照同一回合返回同一实例', viewOf(settled, 3) === viewOf(settled, 3), true)
check('缓存：不同快照互不串', viewOf(settled, 3) === viewOf(dedupSnapshot, 3), false)
check('缓存：同一快照不同回合分开存', keyOf(settled, 3) !== keyOf(settled, 7), true)

/* ------------------------------ 渲染项拆分 ------------------------------ */

check('拆串：空串得到空列表', parseKey(''), [])
check('拆串：手势与工具分开标记', parseKey('/a|b'), [
  { name: 'a', gesture: true },
  { name: 'b', gesture: false },
])
check('拆串：非字符串安全', parseKey(null), [])

/* ------------------------------ 实时提示 ------------------------------ */

const running = {
  locations: { getTurn: () => ['u9', 't9'] },
  nodes: {
    get: (key) => (key === 'u9'
      ? { kind: 'user', data: { content: [{ type: 'text', text: '/ppt-master 开始' }] } }
      : { kind: 'tool-call', data: { root: { phase: 'start', name: 'skill', argsRaw: '{"name":"dsh-doc"}' } } }),
  },
  legacy: { partial: null, runningCalls: [{ name: 'skill', argsRaw: '{"name":"dsh-doc"}' }], turnTimings: new Map([[9, { startTime: 5 }]]) },
  timeline: { turnOrder: [8, 9] },
}
check('实时：最新一轮未结束 → 有内容', liveKeyOf(running), '/ppt-master|dsh-doc')
check('实时：回合号取自最后一轮', runningTurnOf(running), 9)

const finished = { ...running, legacy: { ...running.legacy, turnTimings: new Map([[9, { startTime: 5, endTime: 9 }]]) } }
check('实时：回合已结束 → 空串（让位给回答末尾）', liveKeyOf(finished), '')
check('实时：没有回合顺序 → 空串', liveKeyOf({ timeline: { turnOrder: [] } }), '')
check('实时：null 快照安全', liveKeyOf(null), '')

const noTimings = { ...running, legacy: { partial: null, runningCalls: [{ name: 'skill', argsRaw: '{"name":"dsh-doc"}' }] } }
check('实时：计时表缺失时按运行中调用兜底', runningTurnOf(noTimings), 9)

/* ------------------------------ 座位参数 ------------------------------ */

check('座位参数：TurnLocation 取 .turn', turnNumberOf?.({ turn: 4 }), 4)
check('座位参数：数字直给也认', turnNumberOf?.(6), 6)
check('座位参数：垃圾值返回 null', turnNumberOf?.({ turn: 'x' }), null)

/* ------------------------------ 会话累计 ------------------------------ */

/** 造一个两回合的会话：第 1 轮 dsh-doc；第 2 轮 手势 + dsh-doc + ppt-master。 */
function sessionSnapshot() {
  const nodes = new Map([
    ['t1', { kind: 'tool-call', data: { root: { kind: 'tool-result', name: 'skill', call: { name: 'skill', argsRaw: '{"name":"dsh-doc"}' } } } }],
    ['u2', { kind: 'user', data: { content: [{ type: 'text', text: '/answer-me-with-html 顺便' }] } }],
    ['t2', { kind: 'tool-call', data: { root: { kind: 'tool-result', name: 'skill', call: { name: 'skill', argsRaw: '{"name":"dsh-doc"}' } } } }],
    ['t3', { kind: 'tool-call', data: { root: { kind: 'tool-result', name: 'skill', call: { name: 'skill', argsRaw: '{"name":"ppt-master"}' } } } }],
  ])
  const turnKeys = { 1: ['t1'], 2: ['u2', 't2', 't3'] }
  return {
    timeline: { turnOrder: [1, 2] },
    locations: { getTurn: (turn) => turnKeys[turn] ?? [] },
    nodes: { get: (key) => nodes.get(key) },
    legacy: null,
  }
}

const session = sessionSnapshot()
const view = sessionViewOf(session, 's1')
check('会话累计：不同技能数', view.skills.length, 3)
check('会话累计：总调用次数', view.totalCalls, 4)
check('会话累计：最近使用的排最前', view.skills.map(s => s.name), ['ppt-master', 'dsh-doc', 'answer-me-with-html'])
check('会话累计：同名跨回合累加为 ×2', view.skills.map(s => s.count), [1, 2, 1])
check('会话累计：手势来源被记住', view.skills.map(s => s.gesture), [false, false, true])
check('会话累计：选择器编码串', sessionKeyOf(session, 's1'), 'ppt-master*1|dsh-doc*2|/answer-me-with-html*1')

const parsed = parseSessionKey('ppt-master*1|dsh-doc*2|/answer-me-with-html*1')
check('拆串：技能项', parsed.skills, [
  { name: 'ppt-master', gesture: false, count: 1 },
  { name: 'dsh-doc', gesture: false, count: 2 },
  { name: 'answer-me-with-html', gesture: true, count: 1 },
])
check('拆串：总次数', parsed.totalCalls, 4)
check('拆串：空串得到空汇总', parseSessionKey(''), { skills: [], totalCalls: 0 })

check('会话累计：单回合同名两次算 ×2', [...turnCountsOf(session, 2)].map(([name, stat]) => [name, stat.count]), [
  ['answer-me-with-html', 1],
  ['dsh-doc', 1],
  ['ppt-master', 1],
])

const twiceSameTurn = {
  timeline: { turnOrder: [1] },
  locations: { getTurn: () => ['a', 'b'] },
  nodes: {
    get: (key) => ({ kind: 'tool-call', data: { root: { kind: 'tool-result', name: 'skill', call: { name: 'skill', argsRaw: '{"name":"dsh-doc"}' } } } }),
  },
  legacy: null,
}
const twice = sessionViewOf(twiceSameTurn, 's2')
check('会话累计：一轮内调两次 → ×2', twice.skills, [{ name: 'dsh-doc', gesture: false, count: 2 }])
check('会话累计：一轮内同名只出一行', twice.skills.length, 1)

check('会话累计：空会话为空串', sessionKeyOf({ timeline: { turnOrder: [] } }, 's3'), '')
check('会话累计：null 快照安全', sessionKeyOf(null, 's3'), '')

/* ------------------------------ 节流（C） ------------------------------ */

const throttleFirst = sessionViewOf(paramArrived, 's-throttle')
const throttleSecond = sessionViewOf(paramArrived, 's-throttle')
check('节流：窗口内复用同一结果实例（不重渲染）', throttleFirst === throttleSecond, true)
check('节流：窗口内结果内容正确', throttleFirst.totalCalls, 1)

/* ------------------------------ 产物契约 ------------------------------ */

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
