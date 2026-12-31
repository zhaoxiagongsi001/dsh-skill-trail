/**
 * 纯逻辑层：从 Chat 快照里投影出「某一轮用了哪些技能」。
 *
 * 这里不 import React、不碰 DOM、不读宿主服务，所以能在 Node 里直接断言
 * （`scripts/model-check.mjs`），不用等真机试才知道口径对不对。
 *
 * ## 0.3.0 起的两条口径
 *
 * 1. **手势（`/技能名`）只认宿主给的事实**：宿主在 `agent/pre-step` 里把技能正文
 *    注入成 `source.kind === 'skill-invocation'` 的用户消息，Chat 投影再把名字挂到
 *    同批次用户消息节点的 `data.skillNames` 上（`chat-snapshot-builder.ts` 的
 *    `SkillNameProjector`）。本模块直接读这个字段，**不再自己拿正则扫文本** ——
 *    宿主自己的手势语法是「`/name` 后面必须是空白或行尾」，插件若按更宽的正则猜，
 *    就会把「打了 `/x中文`、宿主根本没加载」的情况显示成已加载。
 * 2. **模型加载的技能看 `skill` 工具调用**：工具名匹配 `isSkillTool`，名字从参数
 *    `{"name":"…"}` 取；流式未闭合时用正则兜一次。DSH 0.4.1 的智能体模式（`ptc`
 *    preset）下根调用是 `run_code`，技能调用作为 PTC 子调用挂在 `root.subCalls` 里，
 *    这里递归整棵工具树收集（`skillCallsInTool`），不只看根工具名。
 * 3. **轮次是否在跑**（实时提示）：0.4.1 起看 `snapshot.timeline.turns` 的
 *    `TurnLocation.status === 'open'`；旧快照没有 `turns` 时退回 `snapshot.legacy`。
 *
 * ## 为什么不再是「每次重算」
 *
 * 旧版按快照重新数一遍节点，缓存键是「回合号 + 本轮第一个节点 key」。上下文压缩
 * 让窗口滑动后，第一个节点换了 → 缓存键对不上 → 从头算 → 被裁掉的节点读不到 →
 * 算成「没用技能」→ 界面上的胶囊行闪一下就不见了。
 *
 * 现在改成**账本**：结果按回合记在内存里，只增不减；每次发布只处理「节点对象换了
 * 的那几个」（同一节点的对象引用不变就直接跳过）。窗口滑动、组件重挂载、上下文
 * 压缩都不会让已经出现过的技能消失。
 *
 * 账本锚点用 `snapshot.nodes` 这个对象：它是每个会话一份、跨发布不换引用的
 * （`ChatSnapshotBuilder.store`），所以既隔离会话，又能在会话销毁时被 WeakMap 回收。
 */

/** 技能调用的工具名（DSH 里技能加载就是一次工具名 = skill 的调用）。 */
export const SKILL_TOOL = 'skill'

/** 序列化分隔符。技能名只含 `[a-z0-9-]`，不可能撞上 `|`。 */
const SEP = '|'

/** 空结果：同一个只读实例，省掉每次新建数组。 */
const EMPTY: readonly string[] = Object.freeze([])

/** 渲染项的空结果（与 EMPTY 分开，避免类型断言）。 */
const EMPTY_ITEMS: readonly { name: string; gesture: boolean }[] = Object.freeze([])

/** 编码后的空结果（与 EMPTY 同义，便于阅读）。 */
export const EMPTY_KEY = ''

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

/* ------------------------------ 账本结构 ------------------------------ */

/** 一轮的技能账本：名字 → 次数与来源，外加「已处理过哪些节点」。 */
interface TurnRecord {
  /** 名字，按首次出现顺序。 */
  readonly order: string[]
  /** 名字 → 次数与是否含手势来源。 */
  readonly counts: Map<string, { count: number; gesture: boolean }>
  /**
   * 已经处理过的节点对象。
   *
   * 用 WeakMap 按**对象引用**记，而不是按 key 存节点本身：节点是不可变值，
   * 内容一变宿主就换新对象，所以「引用没变 = 内容没变」；而 WeakMap 不持有
   * 节点引用，窗口滑走后节点能被正常回收（按 key 存 Map 会把整棵节点树钉在内存里）。
   * 重处理是安全的：所有累计都按出现标识去重，重复折同一节点不会多算。
   */
  readonly seenNodes: WeakMap<object, true>
  /** 已计过的出现标识（callId / 手势节点 / 流式半成品），用于「同一次调用只算一次」。 */
  readonly seenIds: Set<string>
  /** 编码缓存：账本一变就置 null，下次取用时重算（保证引用稳定）。 */
  encoded: readonly string[] | null
  /**
   * 上一次整轮扫完时的快速校验：这一轮 `getTurn` 返回的键数组引用、节点数、
   * 首尾节点对象。三样都没变就整轮跳过（见 `foldTurn`）。
   */
  scanKeys: readonly unknown[] | null
  scanCount: number
  scanFirst: object | null
  scanLast: object | null
}

/** 一个会话的账本：按回合号存。 */
interface SessionLedger {
  readonly turns: Map<number, TurnRecord>
}

/** 单个会话账本里最多保留多少轮（超了从最早的丢）。 */
const TURN_LIMIT = 5000

/**
 * 会话 → 账本。
 *
 * 键是 `snapshot.nodes`：每个会话一份、跨发布不换引用，会话销毁后自动回收，
 * 所以既不会串会话，也不会无限涨内存。
 */
const LEDGERS = new WeakMap<object, SessionLedger>()

/* ------------------------------ 小工具 ------------------------------ */

/**
 * 把任意值收窄成「可以点属性的对象」。
 * @param value - 待收窄的值。
 * @returns 记录对象；不是对象时返回 null。
 */
function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' ? value as Record<string, unknown> : null
}

/**
 * 取快照的节点存储。
 * @param snapshot - Chat 快照根对象。
 * @returns 节点存储对象；形状不对返回 null。
 */
function nodesOf(snapshot: unknown): (Record<string, unknown> & { get: (key: unknown) => unknown }) | null {
  const root = asRecord(snapshot)
  const nodes = asRecord(root?.nodes)
  if (nodes === null || typeof nodes.get !== 'function') return null
  return nodes as Record<string, unknown> & { get: (key: unknown) => unknown }
}

/**
 * 取（必要时创建）某一轮的账本。
 * @param snapshot - Chat 快照。
 * @param turn - 回合号。
 * @returns 账本；快照形状不认识时返回 null。
 */
function recordOf(snapshot: unknown, turn: number): TurnRecord | null {
  const nodes = nodesOf(snapshot)
  if (nodes === null || !Number.isFinite(turn) || turn < 0) return null
  const store = asRecord(snapshot)?.nodes as object
  let ledger = LEDGERS.get(store)
  if (ledger === undefined) {
    ledger = { turns: new Map() }
    LEDGERS.set(store, ledger)
  }
  const existing = ledger.turns.get(turn)
  if (existing !== undefined) return existing
  const created: TurnRecord = {
    order: [],
    counts: new Map(),
    seenNodes: new WeakMap(),
    seenIds: new Set(),
    encoded: null,
    scanKeys: null,
    scanCount: -1,
    scanFirst: null,
    scanLast: null,
  }
  ledger.turns.set(turn, created)
  if (ledger.turns.size > TURN_LIMIT) {
    const oldest = ledger.turns.keys().next().value
    if (oldest !== undefined) ledger.turns.delete(oldest)
  }
  return created
}

/**
 * 记一次技能出现。
 *
 * 「同一次出现只算一次」由 `id` 保证：调用传 callId，手势传「节点 key + 名字」。
 * 同名既被手打又被模型调用时，只累加一次并保留「你指定的」标记（手势语义更明确）。
 * @param record - 这一轮的账本。
 * @param name - 技能名。
 * @param gesture - 是否来自用户 `/技能名` 手势。
 * @param id - 去重标识；空串表示不参与去重。
 */
function push(record: TurnRecord, name: string, gesture: boolean, id: string): void {
  if (typeof name !== 'string' || name === '') return
  if (id !== '') {
    if (record.seenIds.has(id)) return
    record.seenIds.add(id)
  }
  const hit = record.counts.get(name)
  if (hit === undefined) {
    record.counts.set(name, { count: 1, gesture })
    record.order.push(name)
    record.encoded = null
    return
  }
  if (hit.gesture !== gesture) {
    hit.gesture = true
    record.encoded = null
    return
  }
  hit.count += 1
}

/* ------------------------------ 单节点投影 ------------------------------ */

/** 子调用树最大深度（与宿主投影的 256 层上限同量级，防畸形数据卡死）。 */
const MAX_TOOL_TREE_DEPTH = 256

/**
 * 单个工具调用块对应的技能名（只看这一块，不递归）。
 * @param block - 一个 ToolCallBlock（preparing / start / tool-result）。
 * @returns 技能名；不是技能调用或名字未知时返回空串。
 */
function skillNameOfToolBlock(block: Record<string, unknown>): string {
  if (!isSkillTool(block.name)) return ''
  // 已落地：参数挂在 `call` 上；调用头滑出窗口时 `call` 为 null，名字不可知。
  const call = asRecord(block.call)
  if (call !== null) {
    const name = skillNameFromArgs(call.argsRaw)
    if (name !== '') return name
    if (call.argsRaw === undefined) return ''
  }
  // 执行中（phase: 'start'）参数在顶层。
  return skillNameFromArgs(block.argsRaw)
}

/**
 * 递归收集一个 `tool-call` 节点里的技能调用。
 *
 * 0.4.1 的智能体模式（`ptc` preset）下，模型的根工具调用是 `run_code`，
 * 模型通过 `tools.skill(...)` 发出的技能调用挂在 `root.subCalls`（PTC 子调用）里；
 * 传统/旧版程序化调用则直接把 `skill` 作为根调用。两种形态都要认。
 * @param root - `data.root`（ToolCallBlock）。
 * @returns 技能名与 callId 列表，按深度优先、出现顺序排列。
 */
function skillCallsInTool(root: unknown): { name: string; callId: string }[] {
  const found: { name: string; callId: string }[] = []
  const first = asRecord(root)
  if (first === null) return found
  const visited = new WeakSet<object>()
  /** 显式栈：避免畸形深链把调用栈打爆。先压后面的子调用，弹出时才是从左到右。 */
  const stack: { block: Record<string, unknown>; depth: number }[] = [{ block: first, depth: 1 }]
  while (stack.length > 0) {
    const item = stack.pop() as { block: Record<string, unknown>; depth: number }
    const block = item.block
    if (item.depth > MAX_TOOL_TREE_DEPTH || visited.has(block)) continue
    visited.add(block)
    const name = skillNameOfToolBlock(block)
    if (name !== '') {
      const callId = typeof block.callId === 'string' ? block.callId : ''
      found.push({ name, callId })
    }
    const subCalls = block.subCalls
    if (Array.isArray(subCalls)) {
      for (let index = subCalls.length - 1; index >= 0; index -= 1) {
        const child = asRecord(subCalls[index])
        if (child !== null) stack.push({ block: child, depth: item.depth + 1 })
      }
    }
  }
  return found
}

/**
 * 收下助手块里的技能调用（流式进行中的半成品走这条路）。
 * @param record - 这一轮的账本。
 * @param blocks - `AssistantBlock[]`。
 * @param prefix - 去重标识前缀（区分节点来源）。
 */
function foldBlocks(record: TurnRecord, blocks: unknown, prefix: string): void {
  if (!Array.isArray(blocks)) return
  for (let index = 0; index < blocks.length; index += 1) {
    const block = asRecord(blocks[index])
    if (block === null || block.kind !== 'tool-call') continue
    if (!isSkillTool(block.name)) continue
    const name = skillNameFromArgs(block.argsRaw)
    if (name === '') continue
    const callId = typeof block.callId === 'string' ? block.callId : ''
    push(record, name, false, callId !== '' ? callId : `${prefix}:${index}:${name}`)
  }
}

/**
 * 把「宿主已确认的手势技能」收进账本。
 *
 * 名字来自用户消息节点的 `data.skillNames`（0.3.0 起由 `SkillNameProjector` 挂上），
 * 是宿主真正注入过技能的权威名单，插件不再扫文本猜。
 * @param record - 这一轮的账本。
 * @param names - `data.skillNames`。
 * @param key - 节点 key（去重用：同一节点的同一名字只算一次）。
 */
function foldGestureNames(record: TurnRecord, names: unknown, key: string): void {
  if (!Array.isArray(names)) return
  for (const candidate of names) {
    if (typeof candidate !== 'string') continue
    push(record, candidate, true, `g:${key}:${candidate}`)
  }
}

/**
 * 处理一个节点（只在节点对象换过引用时调用）。
 * @param record - 这一轮的账本。
 * @param key - 节点 key。
 * @param node - Chat 节点。
 */
function foldNode(record: TurnRecord, key: string, node: Record<string, unknown>): void {
  const kind = node.kind
  const data = asRecord(node.data)
  if (kind === 'tool-call') {
    for (const hit of skillCallsInTool(data?.root)) {
      push(record, hit.name, false, hit.callId !== '' ? hit.callId : `k:${key}:${hit.name}`)
    }
    return
  }
  if (kind === 'user' || kind === 'steering') {
    foldGestureNames(record, data?.skillNames, key)
    return
  }
  if (kind === 'assistant-step') {
    foldBlocks(record, data?.blocks, key)
  }
}

/* ------------------------------ 折叠入口 ------------------------------ */

/**
 * 取某一回合的节点 key 列表（形状不认识时返回空）。
 * @param snapshot - Chat 快照根对象。
 * @param turn - 回合号。
 * @returns 节点 key 列表。
 */
function turnKeysOf(snapshot: Record<string, unknown>, turn: number): readonly unknown[] {
  const locations = asRecord(snapshot.locations)
  if (locations === null || typeof locations.getTurn !== 'function') return EMPTY
  const keys = (locations.getTurn as (turn: number) => unknown).call(locations, turn)
  return Array.isArray(keys) ? keys : EMPTY
}

/**
 * 把这一轮里「新增或换过引用」的节点折进账本。
 *
 * 增量两层：
 * 1. `seenNodes` 记住上次处理的节点对象，引用没变就整格跳过（不重新解析）；
 * 2. 整轮快速通道 —— 扫完一轮后记下这一轮 `getTurn` 返回的键数组引用、节点数、
 *    首尾节点对象；下次三样全都没变就整轮不扫，只看 partial。
 *
 * 快速通道依赖宿主的事实（0.3.0-rc.2 源码）：内容变化走 `touch`，它会把该轮的键数组
 * `[...keys]` 复制一份换新引用；结构变化走 `rebuild`，键序列变了就换新数组；节点
 * 内容变了对象引用也变（`tool.ts` 的 `buildViewNode` 只在 root 相同才复用当前节点，
 * `withSkillNames` 换名单时也是 `{ ...candidate, data }` 新建）。所以键数组引用相同 +
 * 首尾节点对象相同 = 整轮没动过。唯一的薄弱假设是 `replace` 全量重建：它键序列
 * 没变可能复用旧数组，但重建出来的节点是新对象、首尾会失配，仍然走全扫。
 * 这样每帧代价从「全部回合的全部节点」降回「回合数 + 正在变的那一轮节点数」。
 * 若宿主哪天换成一个每次都新建键数组的实现，这里只是退回全扫，不会算错。
 * @param snapshot - Chat 快照根对象。
 * @param turn - 回合号。
 * @param record - 这一轮的账本。
 */
function foldTurn(snapshot: Record<string, unknown>, turn: number, record: TurnRecord): void {
  const nodes = nodesOf(snapshot)
  if (nodes === null) return
  const keys = turnKeysOf(snapshot, turn)
  const count = keys.length
  const get = nodes.get as (key: unknown) => unknown
  const first = count > 0 ? asRecord(get.call(nodes, keys[0])) : null
  const last = count > 1 ? asRecord(get.call(nodes, keys[count - 1])) : first
  const unchanged = record.scanKeys === keys && record.scanCount === count
    && record.scanFirst === first && record.scanLast === last
  if (!unchanged) {
    for (const key of keys) {
      const node = asRecord(get.call(nodes, key))
      if (node === null) continue
      if (record.seenNodes.has(node)) continue
      record.seenNodes.set(node, true)
      foldNode(record, String(key), node)
    }
    record.scanKeys = keys
    record.scanCount = count
    record.scanFirst = first
    record.scanLast = last
  }
  // 流式兜底：正在写的这一步还没落成节点时，从 partial 里捞。
  const legacy = asRecord(snapshot.legacy)
  const partial = asRecord(legacy?.partial)
  if (partial !== null && partial.turn === turn) {
    foldBlocks(record, partial.blocks, 'p')
  }
}

/**
 * 编码一轮账本：`['/ppt-master', 'dsh-doc']` → `"/ppt-master|dsh-doc"`。
 *
 * 只有一个数据来源，所以不需要第二套真值；编码结果为原始值，React 用
 * `Object.is` 比较，值没变就不重渲染。数组本身按账本缓存，引用也稳定。
 * @param record - 这一轮的账本。
 * @returns 编码后的条目；没有技能时返回空数组。
 */
function encodeTurn(record: TurnRecord): readonly string[] {
  if (record.order.length === 0) return EMPTY
  const cached = record.encoded
  if (cached !== null) return cached
  const encoded = record.order.map((name) => (record.counts.get(name)?.gesture === true ? `/${name}` : name))
  record.encoded = encoded
  return encoded
}

/**
 * 取一轮的账本（并先把新节点折进去）。
 * @param snapshot - Chat 快照。
 * @param turn - 回合号。
 * @returns 账本；拿不到时返回 null。
 */
function bucketOf(snapshot: unknown, turn: number): TurnRecord | null {
  const record = recordOf(snapshot, turn)
  if (record === null) return null
  const root = asRecord(snapshot)
  if (root !== null) foldTurn(root, turn, record)
  return record
}

/* ------------------------------ 对外投影 ------------------------------ */

/**
 * 某一轮实际加载的技能，按首次出现顺序、同名只留一条（回答末尾那一排用）。
 * @param snapshot - Chat 快照。
 * @param turn - 回合号。
 * @returns 编码后的条目（账本没变时返回同一实例）。
 */
export function viewOf(snapshot: unknown, turn: number): readonly string[] {
  const record = bucketOf(snapshot, turn)
  return record === null ? EMPTY : encodeTurn(record)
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
export function turnCountsOf(snapshot: unknown, turn: number): Map<string, { count: number; gesture: boolean }> {
  const record = bucketOf(snapshot, turn)
  return record === null ? new Map() : record.counts
}

/**
 * 选择器返回值：把一回合的技能压成一个字符串。
 *
 * 返回原始值而不是数组，是为了让 React 的 `Object.is` 能判定「没变」。
 * @param snapshot - Chat 快照。
 * @param turn - 回合号。
 * @returns 以 `|` 连接的条目串；空回合为空串。
 */
export function keyOf(snapshot: unknown, turn: number): string {
  const names = viewOf(snapshot, turn)
  return names.length === 0 ? EMPTY_KEY : names.join(SEP)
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

  // 0.4.1 起 ChatSnapshot 不再有 legacy：轮次开闭直接看 timeline.turns 的 TurnLocation.status。
  // open = 起点在窗口内且没有结束事件；closed = 已有 turn/end；unknown = 起止都不可知。
  const turns = timeline?.turns
  if (turns !== null && turns !== undefined && typeof (turns as Map<number, unknown>).get === 'function') {
    const location = asRecord((turns as Map<number, unknown>).get(turn))
    if (location !== null) {
      if (location.status === 'open') return turn
      if (location.status === 'closed') return null
    }
  }

  // 0.3.x 兼容：旧快照没有 timeline.turns，退回 legacy 计时表与运行中调用。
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
 * 本会话（所有回合）的技能汇总，按最后使用倒序。
 *
 * 只读账本、不扫节点：每轮的账本已经在 `bucketOf` 里增量折好，这里只是把
 * 现有回合按顺序拼起来，所以没有再需要「节流」来压成本，也不会出现数字晚半拍。
 * @param snapshot - Chat 快照。
 * @param sessionId - 会话 id（保留参数：账本已按节点存储隔离会话）。
 * @returns 汇总；没有技能时返回空汇总。
 */
export function sessionViewOf(snapshot: unknown, sessionId: string): SessionView {
  void sessionId
  const root = asRecord(snapshot)
  if (root === null) return EMPTY_VIEW
  const timeline = asRecord(root.timeline)
  const order = timeline?.turnOrder
  if (!Array.isArray(order) || order.length === 0) return EMPTY_VIEW

  /** 名字 → 累计次数、来源、最后一次出现的序号。 */
  const acc = new Map<string, { gesture: boolean; count: number; last: number }>()
  let ordinal = 0
  let totalCalls = 0

  for (const turn of order) {
    if (typeof turn !== 'number') continue
    const record = bucketOf(root, turn)
    if (record === null) continue
    for (const [name, stat] of record.counts) {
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

  if (acc.size === 0) return EMPTY_VIEW
  const skills: SkillStat[] = [...acc]
    .sort((left, right) => right[1].last - left[1].last)
    .map(([name, stat]) => ({ name, gesture: stat.gesture, count: stat.count }))
  return { skills, totalCalls }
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
  if (view.skills.length === 0) return EMPTY_KEY
  return view.skills
    .map((skill) => `${skill.gesture ? '/' : ''}${skill.name}*${skill.count}`)
    .join(SEP)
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
  for (const part of key.split(SEP)) {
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
  if (turn === null) return EMPTY_KEY
  return keyOf(snapshot, turn)
}

/**
 * 从座位下发的 `turn` 里取回合号。
 *
 * 0.3.0 给的是 `TurnLocation` 对象（取 `.turn`）；旧版本若直接给数字也认。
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
