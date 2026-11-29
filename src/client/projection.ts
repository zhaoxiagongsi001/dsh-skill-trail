/**
 * 纯逻辑层：从 Chat 快照里投影出「某一轮用了哪些技能」。
 *
 * 这里不 import React、不碰 DOM、不读宿主服务，所以能在 Node 里直接断言
 * （`scripts/model-check.mjs`），不用等真机试才知道口径对不对。
 *
 * 数据从哪来（0.2.2-rc.5 源码依据，见 `docs/M0-扩展点核实.md`）：
 *   - 一轮的节点清单：`snapshot.locations.getTurn(turn)`（不用从头扫全表）；
 *   - 工具调用：`snapshot.nodes.get(key)` 的 `tool-call` 节点，技能名在
 *     `data.root` 里（已落地取 `root.call.argsRaw`，执行中取 `root.argsRaw`）；
 *   - 流式中的半成品：`snapshot.legacy.partial.blocks`（同一回合时兜底）；
 *   - 用户手势：这一轮用户消息文本里的 `/技能名`（宿主会直接把技能正文注入，
 *     不产生 `skill` 工具调用）。
 *
 * 编码约定（决定了这里为什么不需要第二个真值来源）：
 *   一个回合的技能序列被压成**一个字符串** —— `['/ppt-master', 'dsh-doc']`
 *   → `"/ppt-master|dsh-doc"`。带 `/` 前缀的是用户手势，不带的是模型自己调的。
 *   字符串是原始值：React 用 `Object.is` 比较选择器返回，值没变就不重渲染。
 */

/** 技能调用的工具名（DSH 里技能加载就是一次工具名 = skill 的调用）。 */
export const SKILL_TOOL = 'skill'

/** 序列化分隔符。技能名只含 `[a-z0-9-]`，不可能撞上 `|`。 */
const SEP = '|'

/** 用户手打的技能手势：`/技能名`，前后必须是空白或行首/行尾。 */
const GESTURE = /(^|[\s\u3000])\/([a-z0-9][a-z0-9._-]*)(?=$|[\s\u3000])/gu

/** 空结果：同一个只读实例，省掉每次新建数组。 */
const EMPTY: readonly string[] = Object.freeze([])

/** 渲染项的空结果（与 EMPTY 分开，避免类型断言）。 */
const EMPTY_ITEMS: readonly { name: string; gesture: boolean }[] = Object.freeze([])

/* ------------------------------ 基础判定 ------------------------------ */

/**
 * 工具名是不是「加载技能」这一类。
 *
 * 精确 `skill` 是大头；顺带容忍 `mcp__x__skill` 这类带命名空间的写法，
 * 免得换了执行器前缀就整条失效。`skills`（复数）不算。
 * @param toolName - 工具名（可能为 undefined / 空）。
 * @returns 是否属于技能加载。
 */
export function isSkillTool(toolName: unknown): boolean {
  if (typeof toolName !== 'string' || toolName === '') return false
  const lower = toolName.toLowerCase()
  return lower === SKILL_TOOL || /(^|[.:_/-])skill$/u.test(lower)
}

/**
 * 从工具调用参数里取技能名。
 *
 * 参数在快照里可能是字符串（原始 JSON），也可能因为流式还没闭合而残缺；
 * 残缺时用正则兜一次，再兜不到就当这一条没名字（不显示噪音）。
 * @param argsRaw - 原始参数文本或已解析对象。
 * @returns 技能名；取不到返回空串。
 */
export function skillNameFromArgs(argsRaw: unknown): string {
  if (argsRaw === null || argsRaw === undefined) return ''
  let parsed: unknown = argsRaw
  if (typeof parsed === 'string') {
    if (parsed === '') return ''
    try {
      parsed = JSON.parse(parsed)
    } catch {
      const match = /"name"\s*:\s*"([^"\\]+)"/u.exec(parsed)
      return match?.[1] !== undefined ? match[1].split('\n')[0].trim() : ''
    }
  }
  if (parsed !== null && typeof parsed === 'object') {
    const name = (parsed as { name?: unknown }).name
    if (typeof name === 'string' && name !== '') return name.split('\n')[0].trim()
  }
  return ''
}

/**
 * 从一段文本里取用户手打的 `/技能名`。
 * @param text - 用户消息正文。
 * @returns 技能名列表，按出现顺序，已去重。
 */
export function skillsInText(text: unknown): readonly string[] {
  if (typeof text !== 'string' || text.indexOf('/') === -1) return EMPTY
  const found: string[] = []
  const pattern = new RegExp(GESTURE.source, GESTURE.flags)
  let match = pattern.exec(text)
  while (match !== null) {
    const name = match[2]
    // 纯数字（`/2`）与斜杠路径（`/.cache`）不是技能名。
    if (name !== '' && /[a-z]/u.test(name) && found.indexOf(name) === -1) found.push(name)
    match = pattern.exec(text)
  }
  return found.length === 0 ? EMPTY : found
}

/* ------------------------------ 快照读取 ------------------------------ */

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' ? value as Record<string, unknown> : null
}

/**
 * 一个 `tool-call` 节点（或 `runningCalls` 项）对应的技能名。
 * @param root - `data.root` / 运行中的调用对象。
 * @returns 技能名；不是技能调用或名字未知时返回空串。
 */
function skillOfToolRoot(root: unknown): string {
  const record = asRecord(root)
  if (record === null) return ''
  if (!isSkillTool(record.name)) return ''
  // 已落地：参数挂在 `call` 上；调用头滑出窗口时 `call` 为 null，名字不可知。
  const call = asRecord(record.call)
  if (call !== null) {
    const name = skillNameFromArgs(call.argsRaw)
    if (name !== '') return name
    if (call.argsRaw === undefined) return ''
  }
  // 执行中（phase: 'start'）参数在顶层。
  return skillNameFromArgs(record.argsRaw)
}

/**
 * 助手块里的技能调用（流式进行中的半成品走这条路）。
 * @param blocks - `AssistantBlock[]`。
 * @param push - 收下一条。
 */
function collectFromBlocks(blocks: unknown, push: (name: string) => void): void {
  if (!Array.isArray(blocks)) return
  for (const block of blocks) {
    const record = asRecord(block)
    if (record === null) continue
    if (record.kind !== 'tool-call') continue
    if (!isSkillTool(record.name)) continue
    const name = skillNameFromArgs(record.argsRaw)
    if (name !== '') push(name)
  }
}

/**
 * 人类消息里的技能手势。
 * @param content - `ContentBlock[]`。
 * @param push - 收下一条（手势）。
 */
function collectFromContent(content: unknown, push: (name: string) => void): void {
  if (!Array.isArray(content)) return
  for (const block of content) {
    const record = asRecord(block)
    if (record === null) continue
    if (record.type !== 'text' || typeof record.text !== 'string') continue
    for (const name of skillsInText(record.text)) push(name)
  }
}

/** 人类发言的节点种类（现版本是 user，另三种是同一语义的邻居）。 */
const HUMAN_KINDS = new Set(['user', 'steering', 'turn-trigger', 'context'])

/* ------------------------------ 主投影 ------------------------------ */

/**
 * 收集某一轮实际加载的技能，按出现顺序、同名只留一条。
 *
 * 同名既被手打又被模型调用时保留手势那一条（手势先出现，语义更明确）。
 * @param snapshot - Chat 快照（形状宽松，缺字段一律当空）。
 * @param turn - 回合号。
 * @returns 编码后的条目，手势带 `/` 前缀。
 */
export function collectTurnSkills(snapshot: unknown, turn: number): readonly string[] {
  if (!Number.isFinite(turn) || turn < 0) return EMPTY
  const root = asRecord(snapshot)
  if (root === null) return EMPTY

  /** 技能名 → 在结果里的下标，用于同名去重。 */
  const index = new Map<string, number>()
  const out: string[] = []

  const push = (name: string, gesture: boolean): void => {
    if (typeof name !== 'string' || name === '') return
    const at = index.get(name)
    if (at === undefined) {
      index.set(name, out.length)
      out.push(gesture ? `/${name}` : name)
      return
    }
    // 已有同名但要升级成手势：手势比工具调用更早发生，语义更准。
    if (gesture && !out[at].startsWith('/')) out[at] = `/${name}`
  }

  const locations = asRecord(root.locations)
  const nodes = asRecord(root.nodes)
  const keys = typeof locations?.getTurn === 'function'
    ? locations.getTurn(turn) as unknown
    : EMPTY

  if (Array.isArray(keys)) {
    for (const key of keys) {
      const node = typeof nodes?.get === 'function'
        ? asRecord((nodes.get as (k: unknown) => unknown)(key))
        : null
      if (node === null) continue
      const kind = node.kind
      if (kind === 'tool-call') {
        const data = asRecord(node.data)
        const name = skillOfToolRoot(data?.root)
        if (name !== '') push(name, false)
        continue
      }
      if (kind === 'assistant-step') {
        const data = asRecord(node.data)
        collectFromBlocks(data?.blocks, (name) => push(name, false))
        continue
      }
      if (typeof kind === 'string' && HUMAN_KINDS.has(kind)) {
        const data = asRecord(node.data)
        collectFromContent(data?.content ?? node.content, (name) => push(name, true))
      }
    }
  }

  // 流式兜底：正在写的这一步还没落成 tool-call 节点时，从 partial 里捞。
  const legacy = asRecord(root.legacy)
  const partial = asRecord(legacy?.partial)
  if (partial !== null && partial.turn === turn) {
    collectFromBlocks(partial.blocks, (name) => push(name, false))
  }

  return out.length === 0 ? EMPTY : out
}

/* ------------------------------ 缓存与选择器 ------------------------------ */

/** 快照 → (回合号 → 结果)。快照是每次发布新建的不可变对象，WeakMap 不拦 GC。 */
const CACHE = new WeakMap<object, Map<number, readonly string[]>>()

/**
 * 带缓存的投影入口。
 *
 * 一条回答末尾、输入框右侧可能同时有若干个组件问同一个 `(snapshot, turn)`；
 * 缓存让整轮遍历只做一次，其余都是取数组。
 * @param snapshot - Chat 快照。
 * @param turn - 回合号。
 * @returns 编码后的条目（同一快照同一回合返回同一实例）。
 */
export function viewOf(snapshot: unknown, turn: number): readonly string[] {
  const root = asRecord(snapshot)
  if (root === null || !Number.isFinite(turn) || turn < 0) return EMPTY
  let perTurn = CACHE.get(root)
  if (perTurn === undefined) {
    perTurn = new Map()
    CACHE.set(root, perTurn)
  }
  const cached = perTurn.get(turn)
  if (cached !== undefined) return cached
  const value = collectTurnSkills(root, turn)
  perTurn.set(turn, value)
  return value
}

/**
 * 选择器返回值：把一回合的技能压成一个字符串。
 *
 * 返回原始值而不是数组，是为了让 React 的 `Object.is` 能判定「没变」——
 * 数组每次新建实例，会让每个快照都重渲染一次。
 * @param snapshot - Chat 快照。
 * @param turn - 回合号。
 * @returns 以 `|` 连接的条目串；空回合为空串。
 */
export function keyOf(snapshot: unknown, turn: number): string {
  const names = viewOf(snapshot, turn)
  return names.length === 0 ? '' : names.join(SEP)
}

/**
 * 把选择器返回的串拆回渲染项。
 * @param key - `keyOf` 的输出。
 * @returns 渲染项列表；空串得到空列表。
 */
export function parseKey(key: unknown): readonly { name: string; gesture: boolean }[] {
  if (typeof key !== 'string' || key === '') return EMPTY_ITEMS
  const items: { name: string; gesture: boolean }[] = []
  for (const part of key.split(SEP)) {
    if (part === '') continue
    items.push(part.startsWith('/')
      ? { name: part.slice(1), gesture: true }
      : { name: part, gesture: false })
  }
  return items
}

/**
 * 还在进行中的回合号（用于输入框右侧的实时提示）。
 *
 * 判定顺序：最后一轮的计时没有 `endTime` → 在跑；计时表缺失时退回
 * 「有流式半成品或有运行中的调用」。
 * @param snapshot - Chat 快照。
 * @returns 回合号；没有进行中的回合返回 null。
 */
export function runningTurnOf(snapshot: unknown): number | null {
  const root = asRecord(snapshot)
  if (root === null) return null
  const timeline = asRecord(root.timeline)
  const order = timeline?.turnOrder
  if (!Array.isArray(order) || order.length === 0) return null
  const turn = order[order.length - 1]
  if (typeof turn !== 'number') return null

  const legacy = asRecord(root.legacy)
  const timings = legacy?.turnTimings
  if (timings !== null && timings !== undefined && typeof (timings as Map<number, unknown>).get === 'function') {
    const timing = asRecord((timings as Map<number, unknown>).get(turn))
    if (timing !== null) {
      // 有计时、且已有结束时刻 → 这一轮已经结束，实时提示让位给回答末尾那排。
      if (timing.endTime !== undefined && timing.endTime !== null) return null
      return turn
    }
  }
  const partial = asRecord(legacy?.partial)
  const running = legacy?.runningCalls
  if (partial !== null || (Array.isArray(running) && running.length > 0)) return turn
  return null
}

/**
 * 实时提示的选择器：只在「最新一轮还在跑」时返回非空串。
 * @param snapshot - Chat 快照。
 * @returns 技能串；不在跑或没技能时为空串。
 */
export function liveKeyOf(snapshot: unknown): string {
  const turn = runningTurnOf(snapshot)
  if (turn === null) return ''
  return keyOf(snapshot, turn)
}

/** 供组件与测试复用的空串常量。 */
export const EMPTY_KEY = ''

/**
 * 从座位下发的 `turn` 里取回合号。
 *
 * 0.2.2-rc.5 给的是 `TurnLocation` 对象（取 `.turn`）；旧版本若直接给数字也认。
 * @param value - `TurnLocation` 或数字。
 * @returns 回合号；取不到返回 null。
 */
export function turnNumberOf(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  const record = asRecord(value)
  if (record === null) return null
  const inner = record.turn
  return typeof inner === 'number' && Number.isFinite(inner) ? inner : null
}
