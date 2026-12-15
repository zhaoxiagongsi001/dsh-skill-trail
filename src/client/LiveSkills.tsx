/**
 * 输入框右侧的极小实时提示（`conversation.input.right`）。
 *
 * 为什么需要它：对话内的 `turn-tail` 节点要等 `turn/end` 才生成（`turn-tail.ts`
 * 无 `turn/end` 就返回 null），所以「回答还在生成时就看到技能」只能在对话外补。
 * 这里只做一颗内联胶囊，不做浮层、不量坐标 —— 与参考插件那套
 * `getBoundingClientRect` 手算位置的写法刻意不同。
 *
 * 触发条件：最新一轮还在跑（计时没有 `endTime`）**且**这一轮已经有技能。
 * 一轮结束就自动消失，让位给回答末尾那一排，不重复占地方。
 *
 * 与末尾那排共用同一本账本（`projection.ts`），所以交接时末尾那排一出现就是
 * 完整内容，不会先空一下再补。
 */
import { useMemo } from 'react'
import { liveKeyOf, parseKey } from './projection.ts'
import css from './trail.module.css'

/** 选择器 hook 的最小面。 */
type UseChatLike = (selector: (snapshot: unknown) => string) => string

/** 座位下发的 props（只声明用到的）。 */
export interface LiveSkillsProps {
  useChat?: unknown
}

/**
 * 外壳：不调 hook，只判断选择器在不在。
 * @param props - 座位 props。
 * @returns 实时提示或 null。
 */
export function LiveSkills(props: LiveSkillsProps): unknown {
  const useChat = props?.useChat
  if (typeof useChat !== 'function') return null
  return <LiveSkillsBody useChat={useChat as UseChatLike} />
}

interface LiveSkillsBodyProps {
  useChat: UseChatLike
}

/**
 * 主体：只有「技能集合」变化时才重渲染（选择器返回字符串）。
 * @param props - 选择器。
 * @returns 实时提示或 null。
 */
function LiveSkillsBody({ useChat }: LiveSkillsBodyProps): unknown {
  const key = useChat(liveKeyOf)
  const items = useMemo(() => parseKey(key), [key])
  if (items.length === 0) return null
  const first = items[0]
  const rest = items.length - 1
  const full = items.map((item) => `${item.gesture ? '/' : ''}${item.name}`).join('、')
  return (
    <div className={css.live} title={`正在加载技能：${full}`}>
      <span className={css.dot} aria-hidden="true" />
      <span className={css.liveText}>
        {first.gesture ? `/${first.name}` : first.name}
        {rest > 0 ? ` +${rest}` : ''}
      </span>
    </div>
  )
}
