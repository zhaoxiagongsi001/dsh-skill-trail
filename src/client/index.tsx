/**
 * 浏览器半边：把两个界面位置挂上去。
 *
 *   1. `conversation.chat.turnTail` —— 每条回答末尾一行技能胶囊（主功能）；
 *   2. `conversation.input.right`   —— 一轮还在跑时，输入框右侧一颗极小提示。
 *
 * 为什么是这两个座位（0.2.2-rc.5 源码核实，见 `docs/M0-扩展点核实.md`）：
 *   - turnTail 是官方 list 座位、session 作用域、`replaceRisk: none`，渲染在
 *     「已完成回合的操作行之前」；我们返回 null 时整块不占位；
 *   - turnTail 的节点要等 `turn/end` 才生成，所以「跑的时候也要看到」只能
 *     落到输入框右侧这个内联座位（对话内其它能在回合中渲染的座位都要顶掉
 *     内置渲染器，会跟 DSH 升级打架）。
 *
 * 失败策略：注册包 try/catch。插件从 `apply` 抛出会让 cordis fiber 进 FAILED，
 * 连带整个 GUI 起不来；坏掉的入口必须退化成「少这两小块」，不能变成白屏。
 */
import { LiveSkills } from './LiveSkills.tsx'
import { SessionTrail } from './SessionTrail.tsx'
import { TurnSkills } from './TurnSkills.tsx'

/** 回答末尾那一排的座位名（与 README / 排查文档同口径）。 */
export const TURN_SLOT = 'conversation.chat.turnTail'

/** 输入框右侧实时提示的座位名。 */
export const LIVE_SLOT = 'conversation.input.right'

/** 会话头部那一颗「本会话技能」的座位名（标题旁、状态芯片之后）。 */
export const SESSION_SLOT = 'conversation.session.header.actions'

/** 三个入口在各自座位里的 id。 */
export const TURN_ID = 'skill-trail-turn'
export const LIVE_ID = 'skill-trail-live'
export const SESSION_ID = 'skill-trail-session'

/**
 * 本插件依赖的服务。
 *
 * **必须声明，且必须被产物导出**：cordis 4 有服务访问守卫，没在 `inject` 里声明过
 * 的服务，`ctx.xxx` 一读就抛「cannot get property "slots" without inject」。
 *
 * 这条是 2026-11-29 真机排查出来的根因：第一版写成 `ctx.slots ?? ctx.get('slots')`，
 * 左边先抛异常、被 try/catch 吞掉，于是 `apply` 静默返回、界面一片空白 ——
 * 没有报错、没有宿主日志，只有「看不到技能调用」这一个现象。
 */
export const inject = ['slots']

/** 本插件消费的 slots 服务面（结构化声明，不为它拉类型依赖）。 */
interface SlotsFace {
  register(options: Record<string, unknown>, component: (props: never) => unknown): () => void
  inject(key: string, callback: () => () => void): () => void
}

/** 客户端上下文里用到的那一小部分。 */
interface ClientContextLike {
  slots?: unknown
  get?: (name: string) => unknown
}

/**
 * 在 slots 服务形状可接受时取出来。
 *
 * 先用 `get`（不受注入守卫限制）取，取不到再退回属性访问 —— 两条都是防御性的，
 * 正常路径走 `get`，这样即便哪天 `inject` 声明被产物弄丢，也还能挂上。
 * @param ctx - 客户端上下文。
 * @returns slots 服务面；不可用返回 null。
 */
function slotsOf(ctx: ClientContextLike): SlotsFace | null {
  let candidate: unknown
  try {
    candidate = typeof ctx?.get === 'function' ? ctx.get('slots') : undefined
  } catch {
    candidate = undefined
  }
  if (candidate === undefined) {
    try {
      candidate = ctx?.slots
    } catch {
      candidate = undefined
    }
  }
  if (candidate === null || candidate === undefined || typeof candidate !== 'object') return null
  const face = candidate as Partial<SlotsFace>
  if (typeof face.register !== 'function' || typeof face.inject !== 'function') return null
  return face as SlotsFace
}

/**
 * 注册一个入口；任何异常只影响这一块，不影响另一块和整个插件。
 * @param slots - slots 服务面。
 * @param slot - 座位名。
 * @param options - 注册参数。
 * @param component - 组件。
 * @param what - 出错时打日志用的说法。
 */
function mount(
  slots: SlotsFace,
  slot: string,
  options: Record<string, unknown>,
  component: (props: never) => unknown,
  what: string,
): void {
  try {
    slots.inject(slot, () => slots.register(options, component))
  } catch (error: unknown) {
    console.warn(`[skill-trail] ${what}注册失败：`, error)
  }
}

/**
 * 客户端插件主体。
 * @param ctx - 客户端上下文。
 * @returns 无。
 */
export function apply(ctx: ClientContextLike): void {
  let slots: SlotsFace | null = null
  try {
    slots = slotsOf(ctx)
  } catch (error: unknown) {
    console.warn('[skill-trail] 取 slots 服务出错：', error)
    return
  }
  if (slots === null) {
    console.warn('[skill-trail] slots 服务不可用，未挂载技能显示')
    return
  }

  mount(
    slots,
    TURN_SLOT,
    { name: TURN_SLOT, id: TURN_ID, order: 20, label: () => '本轮技能' },
    TurnSkills as never,
    '回答末尾技能行',
  )
  mount(
    slots,
    LIVE_SLOT,
    { name: LIVE_SLOT, id: LIVE_ID, order: 120, label: () => '技能加载中' },
    LiveSkills as never,
    '输入框右侧实时提示',
  )
  // order 30：头部这一排 `创造模式` 是 -10、`1 个后台任务` 是 20，30 正好排在它们右边。
  mount(
    slots,
    SESSION_SLOT,
    { name: SESSION_SLOT, id: SESSION_ID, order: 30, label: () => '本会话技能' },
    SessionTrail as never,
    '会话头部技能入口',
  )
}
