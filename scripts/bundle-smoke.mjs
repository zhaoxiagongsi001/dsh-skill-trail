/**
 * 产物冒烟：把 `lib/client.js` 真的执行一遍。
 *
 * 为什么需要：`build.mjs` 只转译（不跑），`node --check` 只查语法。而客户端产物的
 * 失败形态是「浏览器里静默什么都不发生」——没有报错弹窗、宿主也没有日志。
 * 这里用假的 `window.__ModuleLoader__` / `document` / `fetch` / `react` 把 bundle
 * 完整materialize 一次，再调 `apply`，验证：注册了哪两个座位、组件拿到数据后
 * 到底渲染出什么。任何运行时异常都会在这里炸出来。
 */
import { readFileSync } from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

let passed = 0
const failures = []
function check(label, actual, expected) {
  const a = JSON.stringify(actual)
  const e = JSON.stringify(expected)
  if (a === e) { passed += 1; console.log(`✓ ${label}`); return }
  failures.push(`${label}\n  期望: ${e}\n  实际: ${a}`)
  console.log(`✗ ${label}`)
}

/* ------------------------------ 假浏览器环境 ------------------------------ */

const styles = []
const created = []
const document = {
  querySelector: (selector) => (styles.some(s => selector.includes(s.id)) ? {} : null),
  createElement: (tag) => {
    const el = {
      tagName: tag, id: '', textContent: '', attributes: {},
      setAttribute(name, value) { this.attributes[name] = value },
    }
    created.push(el)
    return el
  },
  head: { appendChild: (el) => styles.push(el) },
  body: {},
  addEventListener: () => {},
  removeEventListener: () => {},
}

const requests = []
const fetchStub = (url, init) => {
  requests.push({ url, body: init?.body })
  return Promise.resolve({ ok: true, status: 204 })
}

/**
 * React 的最小替身，**带状态**：这样能模拟「点开了面板」再看渲染结果。
 * hook 按调用顺序编号；每个组件渲染前把 index 归零。
 */
const hooks = { values: [], refs: [], index: 0, effects: [] }
function resetHooks() { hooks.index = 0 }

const reactStub = {
  createElement: (type, props, ...children) => ({ type, props: props ?? {}, children }),
  Fragment: 'fragment',
  useState: (initial) => {
    const at = hooks.index++
    if (!(at in hooks.values)) hooks.values[at] = typeof initial === 'function' ? initial() : initial
    const set = (next) => { hooks.values[at] = typeof next === 'function' ? next(hooks.values[at]) : next }
    return [hooks.values[at], set]
  },
  useMemo: (factory) => { hooks.index++; return factory() },
  useEffect: (effect) => { hooks.index++; hooks.effects.push(effect) },
  useRef: (initial) => {
    const at = hooks.index++
    if (!(at in hooks.refs)) hooks.refs[at] = { current: initial }
    return hooks.refs[at]
  },
  useCallback: (fn) => { hooks.index++; return fn },
}

let captured = null
const windowStub = {
  __ModuleLoader__: {
    load: (registration) => { captured = registration },
  },
}

/* ------------------------------ 执行 bundle ------------------------------ */

const code = readFileSync(path.join(ROOT, 'lib', 'client.js'), 'utf8')
const platformRequire = (id) => {
  if (id === 'react') return reactStub
  if (id === 'react-dom') return { createPortal: (node) => node }
  if (id === 'react/jsx-runtime') {
    return {
      jsx: (type, props) => ({ type, props: props ?? {}, children: [] }),
      jsxs: (type, props) => ({ type, props: props ?? {}, children: [] }),
      Fragment: 'fragment',
    }
  }
  throw new Error(`platform require("${id}") 未提供`)
}

const runInFakeBrowser = new Function('window', 'document', 'fetch', 'location', code)
runInFakeBrowser(windowStub, document, fetchStub, { hostname: '127.0.0.1' })

check('bundle 调用了 __ModuleLoader__.load', captured !== null, true)
check('注册 id 是包名', captured?.id, 'dsh-skill-trail')
check('factory 是函数', typeof captured?.factory, 'function')

const exportsObj = captured.factory(platformRequire)
check('factory 导出 apply', typeof exportsObj?.apply, 'function')
check('客户端导出声明了 inject [slots]', exportsObj?.inject, ['slots'])

/* ------------------------------ 调 apply ------------------------------ */

/**
 * 造一个「只有 get、没有 slots 属性」的宿主上下文。
 * 这正是本次真机故障的形态：cordis 的服务访问守卫让 `ctx.slots` 直接抛异常，
 * 写成 `ctx.slots ?? ctx.get('slots')` 时兜底永远轮不到。
 */
function ctxWithGetOnly(face) {
  return { get: (name) => (name === 'slots' ? face : undefined) }
}

/** `slots` 属性一读就抛的上下文：模拟未声明 inject 时的守卫行为。 */
function ctxWithThrowingSlots(face) {
  const ctx = { get: (name) => (name === 'slots' ? face : undefined) }
  Object.defineProperty(ctx, 'slots', {
    get() { throw new Error('cannot get property "slots" without inject') },
  })
  return ctx
}

const registrations = []
const injections = []
const fakeSlots = {
  register: (options, component) => {
    registrations.push({ options, component })
    return () => {}
  },
  inject: (key, callback) => {
    injections.push(key)
    callback()
    return () => {}
  },
}

exportsObj.apply({ slots: fakeSlots })

check('apply 申请了三个座位', injections, [
  'conversation.chat.turnTail',
  'conversation.input.right',
  'conversation.session.header.actions',
])
check('注册了三个组件', registrations.length, 3)

// 守卫回归：只有 get() 的上下文也必须能挂上。
const viaGet = []
exportsObj.apply(ctxWithGetOnly({
  register: (options, component) => { viaGet.push(options.id); return () => {} },
  inject: (_key, callback) => { callback(); return () => {} },
}))
check('上下文只有 get() 时也能注册（回归守卫）', viaGet, ['skill-trail-turn', 'skill-trail-live', 'skill-trail-session'])

// 守卫回归：ctx.slots 抛异常时，走 get() 兜底，不能整个 apply 挂掉。
const viaThrowing = []
exportsObj.apply(ctxWithThrowingSlots({
  register: (options, component) => { viaThrowing.push(options.id); return () => {} },
  inject: (_key, callback) => { callback(); return () => {} },
}))
check('ctx.slots 抛异常时仍能注册（回归守卫）', viaThrowing, ['skill-trail-turn', 'skill-trail-live', 'skill-trail-session'])
check('回答末尾座位 id', registrations[0]?.options?.id, 'skill-trail-turn')
check('输入框右侧座位 id', registrations[1]?.options?.id, 'skill-trail-live')
check('三个入口都带 label', registrations.map(r => typeof r.options.label), ['function', 'function', 'function'])

/* ------------------------------ 渲染组件 ------------------------------ */

/**
 * 造一个「第 3 轮用过 dsh-doc 与手打 /ppt-master」的快照。
 *
 * 0.3.0 起手势不再扫文本：名字只认用户消息节点上的 `data.skillNames`
 * （宿主 `SkillNameProjector` 挂的事实）。所以 `content` 只为了形状真实，
 * 真正生效的是 `skillNames`；把 `skillNames` 去掉，这一轮就不该有 `/ppt-master`。
 */
const nodes = new Map([
  ['u3', { kind: 'user', data: { content: [{ type: 'text', text: '/ppt-master 开始' }], skillNames: ['ppt-master'] } }],
  ['t3', { kind: 'tool-call', data: { root: { kind: 'tool-result', name: 'skill', call: { name: 'skill', argsRaw: '{"name":"dsh-doc"}' } } } }],
])
/**
 * 这个会话的节点存储对象：既是取节点的接口，也是账本的锚点
 * （`projection.ts` 用 `snapshot.nodes` 当 WeakMap 键）。同一会话的多份快照
 * 必须复用**同一个** store 对象，否则每次都从空账本重算，就测不到「只增不减」。
 */
const nodesStore = { get: (key) => nodes.get(key) }
const snapshot = {
  locations: { getTurn: (turn) => (turn === 3 ? ['u3', 't3'] : []) },
  nodes: nodesStore,
  legacy: { partial: null, runningCalls: [], turnTimings: new Map([[4, { startTime: 1 }]]) },
  timeline: { turnOrder: [3, 4] },
}
const useChatStub = (selector) => selector(snapshot)

/**
 * 假渲染：把函数组件真的调用下去，直到拿到宿主元素（或 null）。
 * @param node - 元素或 null。
 * @returns 渲染结果。
 */
function render(node) {
  if (node === null || node === undefined || typeof node !== 'object') return node
  if (typeof node.type === 'function') {
    resetHooks()
    return render(node.type({ ...node.props, children: node.props?.children }))
  }
  return node
}

const turnTree = render(registrations[0].component({ turn: { turn: 3 }, useChat: useChatStub }))
check('回答末尾：渲染出容器', typeof turnTree === 'object' && turnTree !== null, true)
const chipChildren = (turnTree?.props?.children ?? []).flat()
const chipTexts = chipChildren.slice(1).map(child => child?.props?.children)
check('回答末尾：手势带 /、工具调用不带', chipTexts, ['/ppt-master', 'dsh-doc'])
check('回答末尾：带座位标记', turnTree?.props?.['data-skill-trail'], 3)

const noneTree = render(registrations[0].component({ turn: { turn: 9 }, useChat: useChatStub }))
check('空回合不渲染', noneTree, null)

const noHookTree = render(registrations[0].component({ turn: { turn: 3 } }))
check('没有 useChat 时安全返回 null', noHookTree, null)

/* --------------------- 新版契约：账本只增不减 / 不扫文本 --------------------- */

// 账本回归：节点被裁掉（`getTurn` 返回空）后重渲染，之前算出的技能不能消失。
// 旧版「每帧重算」正是在这里翻车 —— 窗口一滑第一个节点换了，胶囊闪一下就不见了。
// 这里刻意只换 `locations`、复用同一个 `nodes` 对象，模拟同一会话的新一份快照。
const prunedSnapshot = { ...snapshot, locations: { getTurn: () => [] } }
const prunedTree = render(registrations[0].component({
  turn: { turn: 3 },
  useChat: (selector) => selector(prunedSnapshot),
}))
const prunedTexts = (prunedTree?.props?.children ?? []).flat().slice(1).map(child => child?.props?.children)
check('裁剪后重渲染：同一 nodes 对象上胶囊仍在（账本只增不减）', prunedTexts, ['/ppt-master', 'dsh-doc'])

// 防假报回归：文本里写了 `/dsh-doc`、但宿主没在 `skillNames` 里确认 → 不能显示。
// 守的是「打了 /x、宿主根本没加载，界面却显示成已加载」。
const textOnlyNodes = new Map([
  ['u5', { kind: 'user', data: { content: [{ type: 'text', text: '/dsh-doc' }] } }],
])
const textOnlySnapshot = {
  locations: { getTurn: (turn) => (turn === 5 ? ['u5'] : []) },
  nodes: { get: (key) => textOnlyNodes.get(key) },
  legacy: null,
  timeline: { turnOrder: [5] },
}
const textOnlyTree = render(registrations[0].component({
  turn: { turn: 5 },
  useChat: (selector) => selector(textOnlySnapshot),
}))
check('用户消息只有文本 /dsh-doc、没有 skillNames 时不渲染（不扫文本）', textOnlyTree, null)

// 中途插话（steering）与用户消息走同一条路：漏认就把「插话指定技能」整条丢了。
const steeringNodes = new Map([
  ['s6', { kind: 'steering', data: { content: [{ type: 'text', text: '顺便看看 /dsh-doc' }], skillNames: ['dsh-doc'] } }],
])
const steeringSnapshot = {
  locations: { getTurn: (turn) => (turn === 6 ? ['s6'] : []) },
  nodes: { get: (key) => steeringNodes.get(key) },
  legacy: null,
  timeline: { turnOrder: [6] },
}
const steeringTree = render(registrations[0].component({
  turn: { turn: 6 },
  useChat: (selector) => selector(steeringSnapshot),
}))
const steeringTexts = (steeringTree?.props?.children ?? []).flat().slice(1).map(child => child?.props?.children)
check('steering 节点上的 skillNames 也认（手势同样带 /）', steeringTexts, ['/dsh-doc'])

const liveTree = render(registrations[1].component({ useChat: useChatStub }))
check('实时提示：第 4 轮在跑但没技能 → 不渲染', liveTree, null)

// 同一会话第 4 轮开始跑、用户手打了 /ppt-master：新节点进同一个 store，共用同一本账本。
nodes.set('u4', { kind: 'user', data: { content: [{ type: 'text', text: '/ppt-master' }], skillNames: ['ppt-master'] } })
const liveSnapshot = {
  ...snapshot,
  locations: { getTurn: (turn) => (turn === 4 ? ['u4'] : snapshot.locations.getTurn(turn)) },
}
const liveTree2 = render(registrations[1].component({ useChat: (selector) => selector(liveSnapshot) }))
check('实时提示：在跑的回合有技能 → 渲染', typeof liveTree2 === 'object' && liveTree2 !== null, true)

/* ------------------------------ 会话头部入口 ------------------------------ */

/** 取子节点，兼容 jsx 单子节点与 jsxs 数组两种形态。 */
function kids(node) {
  const child = node?.props?.children
  if (child === undefined || child === null) return []
  return Array.isArray(child) ? child : [child]
}

/**
 * 造一份「两轮、四个技能出现」的会话快照：第 1 轮模型加载 dsh-doc；
 * 第 2 轮用户手打 /answer-me-with-html，随后模型又加载 dsh-doc 与 ppt-master。
 * 手势名字同样只来自 `skillNames`，不再看文本。
 */
const sessionNodes = new Map([
  ['t1', { kind: 'tool-call', data: { root: { kind: 'tool-result', name: 'skill', call: { name: 'skill', argsRaw: '{"name":"dsh-doc"}' } } } }],
  ['u2', { kind: 'user', data: { content: [{ type: 'text', text: '/answer-me-with-html 顺便' }], skillNames: ['answer-me-with-html'] } }],
  ['t2', { kind: 'tool-call', data: { root: { kind: 'tool-result', name: 'skill', call: { name: 'skill', argsRaw: '{"name":"dsh-doc"}' } } } }],
  ['t3', { kind: 'tool-call', data: { root: { kind: 'tool-result', name: 'skill', call: { name: 'skill', argsRaw: '{"name":"ppt-master"}' } } } }],
])
const turnKeys = { 1: ['t1'], 2: ['u2', 't2', 't3'] }
/** 本会话自己的账本锚点（与上面那份快照的 store 无关，互不串账）。 */
const sessionStore = { get: (key) => sessionNodes.get(key) }
const sessionSnapshot = {
  timeline: { turnOrder: [1, 2] },
  locations: { getTurn: (turn) => turnKeys[turn] ?? [] },
  nodes: sessionStore,
  legacy: null,
}
const headerUseChat = (selector) => selector(sessionSnapshot)

/** 空会话：没有回合、没有节点 → 头部入口整块不出现。 */
const emptyStore = { get: () => undefined }
const emptyHeader = render(registrations[2].component({
  useChat: (selector) => selector({
    timeline: { turnOrder: [] }, locations: { getTurn: () => [] }, nodes: emptyStore, legacy: null,
  }),
  sessionId: 'empty',
}))
check('头部入口：本会话没有技能时不渲染', emptyHeader, null)

const headerTree = render(registrations[2].component({ useChat: headerUseChat, sessionId: 's1' }))
const headerParts = kids(headerTree)
const trigger = headerParts[0]
check('头部入口：折叠态是一个按钮', trigger?.type, 'button')
check('头部入口：折叠态 = 技能 + 最近名字 + +N + 箭头', kids(trigger).map(c => c?.props?.children), ['技能', 'ppt-master', '+2', '▾'])
check('头部入口：title 是完整清单', trigger?.props?.title, 'ppt-master\ndsh-doc ×2\n/answer-me-with-html')
check('头部入口：默认不弹面板', headerParts[1] ?? null, null)

// 模拟「点开」：灌入 open=true 与锚点后重渲染
hooks.values[1] = true
hooks.values[2] = { top: 10, left: 10, width: 260 }
const opened = render(registrations[2].component({ useChat: headerUseChat, sessionId: 's1' }))
const openedParts = kids(opened)
const panel = openedParts[1]
check('头部入口：点开后挂上面板', panel?.props?.role, 'dialog')
check('面板：表头统计正确', kids(panel)[0]?.props?.children, '本会话 · 3 个技能 · 共 4 次')
const rows = kids(kids(panel)[1])
check('面板：最近使用的在最上', rows.map(r => kids(r)[0]?.props?.children), ['ppt-master', 'dsh-doc', '/answer-me-with-html'])
check('面板：次数只在 >1 时出现', rows.map(r => kids(r)[1]?.props?.children ?? null), [null, '×2', null])

/* --------------------- 0.4.1：智能体模式 PTC 子调用 + 新时间线 --------------------- */

// 0.4.1 智能体模式下技能调用挂在 run_code 的 subCalls 里；快照没有 legacy 字段。
const ptcNodes = new Map([
  ['tp1', {
    kind: 'tool-call',
    data: {
      root: {
        kind: 'tool-result', callId: 'r1', name: 'run_code',
        call: { name: 'run_code', argsRaw: '{"code":"..."}' },
        subCalls: [
          {
            kind: 'tool-result', callId: 'r1:ptc:1', parentCallId: 'r1', name: 'skill',
            call: { name: 'skill', argsRaw: '{"name":"dsh-doc"}' }, subCalls: [],
          },
        ],
      },
    },
  }],
])
const ptcSnapshot = {
  locations: { getTurn: (turn) => (turn === 11 ? ['tp1'] : []) },
  nodes: { get: (key) => ptcNodes.get(key) },
  timeline: { turnOrder: [11], turns: new Map([[11, { turn: 11, status: 'closed' }]]) },
}
const ptcTurnTree = render(registrations[0].component({ turn: { turn: 11 }, useChat: (selector) => selector(ptcSnapshot) }))
const ptcTurnTexts = (ptcTurnTree?.props?.children ?? []).flat().slice(1).map(child => child?.props?.children)
check('智能体模式：run_code 子调用里的 skill 渲染到回答末尾', ptcTurnTexts, ['dsh-doc'])

const ptcRunNodes = new Map([
  ['tp2', {
    kind: 'tool-call',
    data: {
      root: {
        phase: 'start', callId: 'r2', name: 'run_code', argsRaw: '{"code":"..."}',
        subCalls: [
          { phase: 'start', callId: 'r2:ptc:1', parentCallId: 'r2', name: 'skill', argsRaw: '{"name":"ppt-master"}', subCalls: [] },
        ],
      },
    },
  }],
])
const ptcRunSnapshot = {
  locations: { getTurn: (turn) => (turn === 12 ? ['tp2'] : []) },
  nodes: { get: (key) => ptcRunNodes.get(key) },
  timeline: { turnOrder: [12], turns: new Map([[12, { turn: 12, status: 'open' }]]) },
}
const ptcLiveTree = render(registrations[1].component({ useChat: (selector) => selector(ptcRunSnapshot) }))
check('智能体模式：运行中回合（无 legacy）实时提示渲染', ptcLiveTree?.props?.title, '正在加载技能：ppt-master')

// 会话头部入口：同一份 0.4.1 快照应能统计到子调用里的技能。
hooks.values[1] = false
hooks.values[2] = null
const ptcHeader = render(registrations[2].component({ useChat: (selector) => selector(ptcSnapshot), sessionId: 's-ptc' }))
check('智能体模式：会话头部入口显示子调用技能', kids(kids(ptcHeader)[0]).map(c => c?.props?.children ?? null), ['技能', 'dsh-doc', null, '▾'])

check('样式已注入 <head>', styles.length > 0, true)

console.log(`\n${failures.length === 0 ? '✓ 全部通过' : '✗ 有失败'}：${passed}/${passed + failures.length}`)
if (failures.length > 0) {
  console.error('\n' + failures.join('\n\n'))
  process.exit(1)
}
