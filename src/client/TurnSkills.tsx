/**
 * 回答末尾那一排技能胶囊（`conversation.chat.turnTail`）。
 *
 * 口径：只回答「这一轮用了哪些技能」，不列 pwsh / read / write 这些底层工具。
 * 一轮没用技能就返回 null —— 座位本身在 `tail === null` 时不占位，所以界面上
 * 不会有任何空白痕迹。
 *
 * 为什么这样做就够（0.3.0-rc.2 源码核实）：
 *   - 座位是 session 作用域，标准 props 自带 `useChat` 选择器（`slots.ts`
 *     的 `SessionStandardProps`），不需要像参考插件那样用 global store 中转；
 *   - 选择器返回**字符串**，值没变 React 不重渲染；
 *   - 投影结果记在按会话锚定的账本里、只增不减，所以窗口滑动或组件重挂载
 *     不会让已经出现过的技能消失（旧版「每帧重算」的老毛病）。
 *
 * 失败姿态：拿不到 `useChat`、拿不到回合号、数据形状不认识 → 一律不渲染。
 * 组件从 render 抛出会把整条对话打白屏，这是不能接受的最坏结果。
 */
import { useMemo } from 'react'
import { keyOf, parseKey, turnNumberOf } from './projection.ts'
import css from './trail.module.css'

/** 选择器 hook 的最小面（结构化声明，不为它拉 @types 依赖）。 */
type UseChatLike = (selector: (snapshot: unknown) => string) => string

/** 座位下发的 props（只声明用到的）。 */
export interface TurnSkillsProps {
  /** `TurnLocation`（对象，取 `.turn`）；旧版若直接给数字也认。 */
  turn?: unknown
  /** Chat 选择器；缺席表示对话视图没挂上。 */
  useChat?: unknown
  /** 座位 owner 给的回合末端序号；本插件不用，留着避免误传。 */
  seq?: unknown
}

/**
 * 外壳：只做条件判断，不调 hook。hook 全部下沉到 `TurnSkillsBody`，
 * 这样「有 useChat / 没 useChat」不会改变同一次挂载里 hook 的调用数量。
 * @param props - 座位 props。
 * @returns 胶囊行或 null。
 */
export function TurnSkills(props: TurnSkillsProps): unknown {
  const turn = turnNumberOf(props?.turn)
  const useChat = props?.useChat
  if (turn === null || typeof useChat !== 'function') return null
  return <TurnSkillsBody turn={turn} useChat={useChat as UseChatLike} />
}

interface TurnSkillsBodyProps {
  turn: number
  useChat: UseChatLike
}

/**
 * 主体：订阅这一轮，技能集合变了才重渲染。
 * @param props - 回合号与选择器。
 * @returns 胶囊行或 null。
 */
function TurnSkillsBody({ turn, useChat }: TurnSkillsBodyProps): unknown {
  const key = useChat((snapshot: unknown) => keyOf(snapshot, turn))
  const items = useMemo(() => parseKey(key), [key])
  if (items.length === 0) return null
  return (
    <div className={css.trail} data-skill-trail={turn}>
      <span className={css.lead}>技能</span>
      {items.map((item) => (
        <span
          key={item.name}
          className={item.gesture ? `${css.chip} ${css.chipGesture}` : css.chip}
          title={item.gesture ? `你指定的技能：/${item.name}` : `模型加载的技能：${item.name}`}
        >
          {item.gesture ? `/${item.name}` : item.name}
        </span>
      ))}
    </div>
  )
}
