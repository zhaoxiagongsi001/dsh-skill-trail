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

/**
 * 用户手打的技能手势：`/技能名`。
 *
 * 前面必须是行首或空白；后面允许行尾、空白、中文标点或汉字 —— 中文输入法里
 * 「/ppt-master做PPT」不带空格是常态，旧规则要求后面必须空白，这种写法会被漏掉。
 * 斜杠和点仍然不算边界，所以 `/usr/local/bin`、`1/2` 这类不会被误认。
 */
const GESTURE = /(^|[\s\u3000])\/([a-z0-9][a-z0-9._-]*)(?=$|[\s\u3000，。、；：！？）】》“”‘’"']|[\u4e00-\u9fff])/gu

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

/** 从工具调用根节点上取技能名与调用 id；不是技能调用时两者都为空。 */
interface SkillRef {
  /** 技能名；取不到为空串。 */
  readonly name: string
  /** 这次调用的 callId；同一个调用在快照里可能出现两份，用它去重。 */
  readonly callId: string
}

/** 空结果（同一实例）。 */
const EMPTY_SKILL: SkillRef = { name: '', callId: '' }

/**
 * 一个 `tool-call` 节点（或 `runningCalls` 项）对应的技能名。
 * @param root - `data.root` / 运行中的调用对象。
 * @returns 技能名与 callId；不是技能调用或名字未知时都为空串。
 */
function skillOfToolRoot(root: unknown): SkillRef {
  const record = asRecord(root)
  if (record === null) return EMPTY_SKILL
  if (!isSkillTool(record.name)) return EMPTY_SKILL
  const callId = typeof record.callId === 'string' ? record.callId : ''
  // 已落地：参数挂在 `call` 上；调用头滑出窗口时 `call` 为 null，名字不可知。
  const call = asRecord(record.call)
  if (call !== null) {
    const name = skillNameFromArgs(call.argsRaw)
    if (name !== '') return { name, callId }
    if (call.argsRaw === undefined) return { name: '', callId }
  }
  // 执行中（phase: 'start'）参数在顶层。
  return { name: skillNameFromArgs(record.argsRaw), callId }
}

/**
 * 助手块里的技能调用（流式进行中的半成品走这条路）。
 *
 * 注意：同一个调用会同时出现在 `tool-call` 节点和助手消息的 `blocks` 里，
 * 两处 `callId` 相同，由 `push` 去重。
 * @param blocks - `AssistantBlock[]`。
 * @param push - 收下一条（带 callId）。
 */
function collectFromBlocks(blocks: unknown, push: (name: string, callId: string) => void): void {
  if (!Array.isArray(blocks)) return
  for (const block of blocks) {
    const record = asRecord(block)
    if (record === null) continue
    if (record.kind !== 'tool-call') continue
    if (!isSkillTool(record.name)) continue
    const name = skillNameFromArgs(record.argsRaw)
    if (name !== '') push(name, typeof record.callId === 'string' ? record.callId : '')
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
 * 一轮的技能账本：技能名 → 出现次数与来源，键按首次出现顺序排列。
 *
 * 与「只留一条」的展示口径分开：回答末尾那一排要的是去重后的名字，会话头部
 * 要的是**次数**（同名调两次就是 ×2），所以这里保存计数，展示层各取所需。
 */
export interface TurnBucket {
  /** 技能名 → 次数与是否含手势来源。 */
  readonly counts: Map<string, { count: number; gesture: boolean }>
  /** 首次出现顺序的编码条目（手势带 `/` 前缀），同名只留一条。 */
  readonly keys: readonly string[]
}

/** 空账本：同一实例，省掉每次新建。 */
const EMPTY_BUCKET: TurnBucket = { counts: new Map(), keys: EMPTY }

/**
 * 收集某一轮加载的技能与次数。
 *
 * 同名既被手打又被模型调用时，`gesture` 置真（手势语义更明确），次数照常累加。
 * @param snapshot - Chat 快照（形状宽松，缺字段一律当空）。
 * @param turn - 回合号。
 * @param keyList - 该回合的节点 key 列表（调用方已取好，避免重复 `getTurn`）。
 * @returns 该轮账本。
 */
function computeTurnBucket(
  snapshot: unknown,
  turn: number,
  keyList: readonly unknown[] = EMPTY,
): TurnBucket {
  if (!Number.isFinite(turn) || turn < 0) return EMPTY_BUCKET
  const root = asRecord(snapshot)
  if (root === null) return EMPTY_BUCKET

  const counts = new Map<string, { count: number; gesture: boolean }>()
  /** 已计过的 callId：同一个调用在快照里有两份（独立节点 + 助手块），只算一次。 */
  const seenCalls = new Set<string>()

  const push = (name: string, gesture: boolean, callId = ''): void => {
    if (typeof name !== 'string' || name === '') return
    if (callId !== '') {
      if (seenCalls.has(callId)) return
      seenCalls.add(callId)
    }
    const hit = counts.get(name)
    if (hit === undefined) {
      counts.set(name, { count: 1, gesture })
      return
    }
    // 同名但来源不同（你手打 `/x`，模型又调了 x）只算一次，保留「你指定的」标记。
    if (hit.gesture !== gesture) {
      hit.gesture = true
      return
    }
    hit.count += 1
  }

  const nodes = asRecord(root.nodes)
  const keys = keyList

  if (Array.isArray(keys)) {
    for (const key of keys) {
      const node = typeof nodes?.get === 'function'
        ? asRecord((nodes.get as (k: unknown) => unknown)(key))
        : null
      if (node === null) continue
      const kind = node.kind
      if (kind === 'tool-call') {
        const data = asRecord(node.data)
        const hit = skillOfToolRoot(data?.root)
        if (hit.name !== '') push(hit.name, false, hit.callId)
        continue
      }
      if (kind === 'assistant-step') {
        const data = asRecord(node.data)
        collectFromBlocks(data?.blocks, (name, callId) => push(name, false, callId))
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
    collectFromBlocks(partial.blocks, (name, callId) => push(name, false, callId))
  }

  if (counts.size === 0) return EMPTY_BUCKET
  const encoded: string[] = []
  for (const [name, stat] of counts) encoded.push(stat.gesture ? `/${name}` : name)
  return { counts, keys: encoded }
}

/* ------------------------------ 缓存与选择器 ------------------------------ */

/** 取某一回合的节点 key 列表（形状不认识时返回空）。 */
function turnKeysOf(snapshot: Record<string, unknown>, turn: number): readonly unknown[] {
  const locations = asRecord(snapshot.locations)
  const keys = typeof locations?.getTurn === 'function'
    ? locations.getTurn(turn) as unknown
    : EMPTY
  return Array.isArray(keys) ? keys : EMPTY
}

/**
 * 一个节点的「内容细节」：阶段 + 参数长度（或 assistant 块数 + 末块参数长度）。
 *
 * 关键点：**参数到达不会新增节点**，只会让同一个节点的内容变长。旧版指纹只看
 * 「节点个数 + 最后节点锚号」，于是参数到了也判成「没变」，统计要等下一个节点
 * 出现才刷新 —— 这就是「技能用了、统计反应一会才出来」的根因。
 * @param node - Chat 节点。
 * @returns 细节串。
 */
function turnDetailOf(node: unknown): string {
  const record = asRecord(node)
  if (record === null) return ''
  const anchor = typeof record.anchorSeq === 'number' ? record.anchorSeq : ''
  const data = asRecord(record.data)
  const root = asRecord(data?.root)
  if (root !== null) {
    const phase = typeof root.phase === 'string' ? root.phase : ''
    const call = asRecord(root.call)
    const args = typeof root.argsRaw === 'string'
      ? root.argsRaw
      : typeof call?.argsRaw === 'string' ? call.argsRaw : ''
    return `${String(anchor)}:${phase}:${args.length}`
  }
  const blocks = data?.blocks
  if (Array.isArray(blocks)) {
    const last = asRecord(blocks[blocks.length - 1])
    const args = typeof last?.argsRaw === 'string' ? last.argsRaw.length : 0
    return `${String(anchor)}:b${blocks.length}:${args}`
  }
  return String(anchor)
}

/**
 * 一轮的内容指纹：节点个数 + 最后节点 key + 最后节点的内容细节。
 *
 * 相对旧版多出来的就是「内容细节」，让「同一节点参数变长」也能被感知；
 * 已定型的回合（回合结束后内容不再变）命中率接近 100%，成本 O(1)。
 * @param snapshot - Chat 快照根对象。
 * @param keyList - 该回合节点 key 列表。
 * @returns 指纹串。
 */
function turnStampOf(snapshot: Record<string, unknown>, keyList: readonly unknown[]): string {
  if (keyList.length === 0) return '0'
  const last = keyList[keyList.length - 1]
  const nodes = asRecord(snapshot.nodes)
  const node = typeof nodes?.get === 'function'
    ? (nodes.get as (k: unknown) => unknown)(last)
    : null
  return `${keyList.length}:${String(last)}:${turnDetailOf(node)}`
}

/**
 * 一回合的缓存键：回合号 + 该回合第一个节点 key。
 *
 * 节点 key 是全局唯一的事件标识，所以跨会话不会串；不含节点个数，是为了让
 * 「压缩后窗口变短」仍能找回同一轮之前算出的结果。
 * @param turn - 回合号。
 * @param keyList - 该回合节点 key 列表。
 * @returns 缓存键。
 */
function turnCacheKey(turn: number, keyList: readonly unknown[]): string {
  const first = keyList.length > 0 ? String(keyList[0]) : ''
  return `${turn}|${first}`
}

/** 回合账本缓存条目。 */
interface TurnCacheEntry {
  readonly stamp: string
  readonly bucket: TurnBucket
}

/**
 * 跨快照的回合账本缓存。
 *
 * 旧版是「快照 → 回合」的 WeakMap，等于每个新快照都要把所有回合重算一遍；
 * 长会话里每回合一个组件，流式时每帧几百次重算。改成按回合缓存后，只有
 * 指纹真的变了的回合才重算。
 */
const TURN_CACHE = new Map<string, TurnCacheEntry>()

/** 缓存上限：超了从最早的开始丢（Map 保持插入顺序）。 */
const TURN_CACHE_LIMIT = 4000

/**
 * 带缓存的账本入口。
 *
 * 内容被裁（上下文压缩后调用头丢失、`call` 变 null）导致这一轮算空时，
 * **沿用之前记住的非空结果** —— 统计宁可多，不能因为窗口滑动就凭空变少。
 * @param snapshot - Chat 快照。
 * @param turn - 回合号。
 * @returns 该轮账本。
 */
function bucketOf(snapshot: unknown, turn: number): TurnBucket {
  const root = asRecord(snapshot)
  if (root === null || !Number.isFinite(turn) || turn < 0) return EMPTY_BUCKET
  const keyList = turnKeysOf(root, turn)
  const cacheKey = turnCacheKey(turn, keyList)
  const stamp = turnStampOf(root, keyList)
  const cached = TURN_CACHE.get(cacheKey)
  if (cached !== undefined && cached.stamp === stamp) return cached.bucket
  const computed = computeTurnBucket(root, turn, keyList)
  // 这一轮以前有技能、现在算不出来（调用头被裁）→ 用记住的那份，别让统计变少。
  if (computed.counts.size === 0 && cached !== undefined && cached.bucket.counts.size > 0) {
    // 顺手把指纹前进到当前值：下次同样的快照直接命中，不再重复做一次空计算。
    TURN_CACHE.set(cacheKey, { stamp, bucket: cached.bucket })
    return cached.bucket
  }
  TURN_CACHE.set(cacheKey, { stamp, bucket: computed })
  if (TURN_CACHE.size > TURN_CACHE_LIMIT) {
    const oldest = TURN_CACHE.keys().next().value
    if (oldest !== undefined) TURN_CACHE.delete(oldest)
  }
  return computed
}

/**
 * 某一轮实际加载的技能，按首次出现顺序、同名只留一条（回答末尾那一排用）。
 * @param snapshot - Chat 快照。
 * @param turn - 回合号。
 * @returns 编码后的条目（同一快照同一回合返回同一实例）。
 */
export function viewOf(snapshot: unknown, turn: number): readonly string[] {
  return bucketOf(snapshot, turn).keys
}

/**
 * 兼容入口：与 `viewOf` 同义，保留给离线断言使用。
 * @param snapshot - Chat 快照。
 * @param turn - 回合号。
 * @returns 编码后的条目。
 */
export function collectTurnSkills(snapshot: unknown, turn: number): readonly string[] {
  return viewOf(snapshot, turn)
}

/**
 * 某一轮每个技能被调了几次（会话头部累计用）。
 * @param snapshot - Chat 快照。
 * @param turn - 回合号。
 * @returns 名字 → 次数与来源。
 */
export function turnCountsOf(snapshot: unknown, turn: number): TurnBucket['counts'] {
  return bucketOf(snapshot, turn).counts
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
 * 会话维度的一个技能：本会话共调了几次、是否含手打来源。
 */
export interface SkillStat {
  readonly name: string
  readonly gesture: boolean
  readonly count: number
}

/** 会话维度的汇总。 */
export interface SessionView {
  /** 按最后使用时间倒序：最近用的在最前。 */
  readonly skills: readonly SkillStat[]
  /** 所有技能加起来一共调了多少次。 */
  readonly totalCalls: number
}

/** 空汇总。 */
const EMPTY_VIEW: SessionView = { skills: EMPTY as never, totalCalls: 0 }

/**
 * 头部统计的节流窗口（毫秒）。
 *
 * 进行中的回合只要「没有新增节点」（指纹不变），窗口内复用上一次汇总 ——
 * 出字时不再逐帧扫全表，数字最多晚半拍。换了新节点立即重算。
 */
const SWEEP_MS = 180

/** 每个会话上一次汇总的结果，用于节流。 */
interface SweepEntry {
  readonly at: number
  readonly throttleKey: string
  readonly stamp: string
  readonly view: SessionView
}

const SWEEP = new Map<string, SweepEntry>()

/**
 * 本会话（所有回合）的技能汇总，按最后使用倒序。
 *
 * 每回合走 `bucketOf` 的跨快照缓存（指纹含「最后节点参数长度」，参数到达即失效），
 * 所以统计不再等下一个节点出现才刷新；上下文压缩丢了调用头时，用记住的历史兜底。
 * @param snapshot - Chat 快照。
 * @param sessionId - 会话 id（节流分桶用；为空时按单一桶处理）。
 * @returns 汇总；没有技能时返回空汇总。
 */
export function sessionViewOf(snapshot: unknown, sessionId: string): SessionView {
  const root = asRecord(snapshot)
  if (root === null) return EMPTY_VIEW
  const timeline = asRecord(root.timeline)
  const order = timeline?.turnOrder
  if (!Array.isArray(order) || order.length === 0) return EMPTY_VIEW

  const bucketKey = sessionId === '' ? '_' : sessionId
  const running = runningTurnOf(root)
  const now = Date.now()
  const runningKeys = running === null ? EMPTY : turnKeysOf(root, running)
  const runningStamp = running === null ? '' : turnStampOf(root, runningKeys)
  const throttleKey = running === null ? '' : `${bucketKey}|${running}`

  const swept = SWEEP.get(bucketKey)
  if (swept !== undefined
    && running !== null
    && swept.throttleKey === throttleKey
    && swept.stamp === runningStamp
    && now - swept.at < SWEEP_MS) {
    return swept.view
  }

  /** 名字 → 累计次数、来源、最后一次出现的序号。 */
  const acc = new Map<string, { gesture: boolean; count: number; last: number }>()
  let ordinal = 0
  let totalCalls = 0

  for (const turn of order) {
    if (typeof turn !== 'number') continue
    const bucket = bucketOf(root, turn)
    for (const [name, stat] of bucket.counts) {
      ordinal += 1
      totalCalls += stat.count
      const hit = acc.get(name)
      if (hit === undefined) {
        acc.set(name, { gesture: stat.gesture, count: stat.count, last: ordinal })
        continue
      }
      hit.count += stat.count
      if (stat.gesture) hit.gesture = true
      hit.last = ordinal
    }
  }

  if (acc.size === 0) {
    SWEEP.set(bucketKey, { at: now, throttleKey, stamp: runningStamp, view: EMPTY_VIEW })
    return EMPTY_VIEW
  }
  const skills: SkillStat[] = [...acc]
    .sort((left, right) => right[1].last - left[1].last)
    .map(([name, stat]) => ({ name, gesture: stat.gesture, count: stat.count }))
  const view: SessionView = { skills, totalCalls }
  SWEEP.set(bucketKey, { at: now, throttleKey, stamp: runningStamp, view })
  return view
}


/**
 * 选择器返回值：把会话汇总压成一个字符串。
 *
 * 编码：`[/]名字*次数`，多项用 `|` 连接；空会话为空串。返回原始值，React 用
 * `Object.is` 判定，值没变就不重渲染。
 * @param snapshot - Chat 快照。
 * @param sessionId - 会话 id。
 * @returns 编码串。
 */
export function sessionKeyOf(snapshot: unknown, sessionId: string): string {
  const view = sessionViewOf(snapshot, sessionId)
  if (view.skills.length === 0) return ''
  return view.skills
    .map((skill) => `${skill.gesture ? '/' : ''}${skill.name}*${skill.count}`)
    .join('|')
}

/**
 * 把选择器返回值拆回渲染项。
 * @param key - `sessionKeyOf` 的输出。
 * @returns 汇总；空串返回空汇总。
 */
export function parseSessionKey(key: unknown): SessionView {
  if (typeof key !== 'string' || key === '') return EMPTY_VIEW
  const skills: SkillStat[] = []
  let totalCalls = 0
  for (const part of key.split('|')) {
    if (part === '') continue
    const star = part.lastIndexOf('*')
    const raw = star === -1 ? part : part.slice(0, star)
    const parsed = star === -1 ? 1 : Number.parseInt(part.slice(star + 1), 10)
    const count = Number.isFinite(parsed) && parsed > 0 ? parsed : 1
    const gesture = raw.startsWith('/')
    const name = gesture ? raw.slice(1) : raw
    if (name === '') continue
    skills.push({ name, gesture, count })
    totalCalls += count
  }
  return { skills, totalCalls }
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
