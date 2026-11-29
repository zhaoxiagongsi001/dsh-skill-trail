/**
 * 会话头部那一颗「本会话技能」入口（`conversation.session.header.actions`）。
 *
 * 折叠态：`技能 最近用的名字 +其余种数 ▾`
 * 展开态：下拉清单，按最后使用倒序，同名多次显示 `×N`。
 *
 * 为什么落在这个座位：头部这一排 `创造模式` 的 order 是 -10、`1 个后台任务` 是 20，
 * 我们取 30 就正好排在它们右边（老板红框的位置）。
 *
 * 为什么必须门户：座位声明里写明「overflow is clipped and faded before the
 * utilities, so overlays must portal」——直接画在头部里会被裁掉。`react-dom`
 * 在客户端种子模块表里（`react` / `react-dom` / `react-dom/client` 都预置），
 * 所以用 `createPortal` 挂到 `document.body`，按按钮矩形定位。
 *
 * 失败姿态：拿不到 `useChat`、会话没有技能 → 不渲染；量不到按钮矩形 → 只显示
 * 折叠态、不弹面板（宁可点不开，也不弹到错的地方）。
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { parseSessionKey, sessionKeyOf } from './projection.ts'
import css from './trail.module.css'

/** 选择器 hook 的最小面。 */
type UseChatLike = (selector: (snapshot: unknown) => string) => string

/** 面板与按钮的间距、面板最大宽度。 */
const PANEL_GAP = 6
const PANEL_WIDTH = 260

/** 座位下发的 props（只声明用到的）。 */
export interface SessionTrailProps {
  useChat?: unknown
  sessionId?: unknown
}

interface Anchor {
  top: number
  left: number
  width: number
}

/**
 * 外壳：只判断选择器在不在，不调 hook。
 * @param props - 座位 props。
 * @returns 入口或 null。
 */
export function SessionTrail(props: SessionTrailProps): unknown {
  const useChat = props?.useChat
  const sessionId = typeof props?.sessionId === 'string' ? props.sessionId : ''
  if (typeof useChat !== 'function') return null
  return <SessionTrailBody useChat={useChat as UseChatLike} sessionId={sessionId} />
}

interface SessionTrailBodyProps {
  useChat: UseChatLike
  sessionId: string
}

/**
 * 主体：订阅本会话的技能汇总，变了才重渲染。
 * @param props - 选择器与会话 id。
 * @returns 折叠按钮（打开时附带门户面板）。
 */
function SessionTrailBody({ useChat, sessionId }: SessionTrailBodyProps): unknown {
  const key = useChat((snapshot: unknown) => sessionKeyOf(snapshot, sessionId))
  const view = useMemo(() => parseSessionKey(key), [key])
  const [open, setOpen] = useState(false)
  const [anchor, setAnchor] = useState<Anchor | null>(null)
  const triggerRef = useRef<HTMLElement | null>(null)
  const panelRef = useRef<HTMLElement | null>(null)

  // 打开时：点面板外、按 Esc 都收起。监听器只在打开期间存在。
  useEffect(() => {
    if (!open) return undefined
    const onPointerDown = (event: Event): void => {
      const target = event.target as Node | null
      if (target === null) return
      if (triggerRef.current?.contains(target) === true) return
      if (panelRef.current?.contains(target) === true) return
      setOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown, true)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown, true)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  if (view.skills.length === 0) return null
  const latest = view.skills[0]
  const others = view.skills.length - 1
  const full = view.skills
    .map((skill) => `${skill.gesture ? '/' : ''}${skill.name}${skill.count > 1 ? ` ×${skill.count}` : ''}`)
    .join('\n')

  const toggle = (): void => {
    if (open) {
      setOpen(false)
      return
    }
    const rect = triggerRef.current?.getBoundingClientRect()
    if (rect === undefined) {
      setAnchor(null)
      setOpen(false)
      return
    }
    const width = Math.min(PANEL_WIDTH, Math.max(180, window.innerWidth - 24))
    setAnchor({
      top: Math.round(rect.bottom + PANEL_GAP),
      left: Math.max(8, Math.min(Math.round(rect.right - width), window.innerWidth - width - 8)),
      width,
    })
    setOpen(true)
  }

  const trigger = (
    <button
      ref={triggerRef as never}
      type="button"
      className={css.trigger}
      onClick={toggle}
      aria-expanded={open}
      title={full}
      data-skill-trail-session={view.skills.length}
    >
      <span className={css.triggerLabel}>技能</span>
      <span className={css.triggerName}>{latest.gesture ? `/${latest.name}` : latest.name}</span>
      {others > 0 ? <span className={css.triggerMore}>{`+${others}`}</span> : null}
      <span className={css.caret} aria-hidden="true">▾</span>
    </button>
  )

  const panel = open && anchor !== null
    ? createPortal(
        <div
          ref={panelRef as never}
          className={css.panel}
          style={{ top: `${anchor.top}px`, left: `${anchor.left}px`, width: `${anchor.width}px` }}
          role="dialog"
          aria-label="本会话技能"
        >
          <div className={css.panelHead}>{`本会话 · ${view.skills.length} 个技能 · 共 ${view.totalCalls} 次`}</div>
          <div className={css.panelBody}>
            {view.skills.map((skill) => (
              <div key={skill.name} className={css.row}>
                <span className={css.rowName}>{skill.gesture ? `/${skill.name}` : skill.name}</span>
                {skill.count > 1 ? <span className={css.rowCount}>{`×${skill.count}`}</span> : null}
              </div>
            ))}
          </div>
        </div>,
        document.body,
      )
    : null

  return (
    <>
      {trigger}
      {panel}
    </>
  )
}
