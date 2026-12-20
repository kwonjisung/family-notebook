import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { Link, useLocation } from 'react-router-dom'
import { RecordIcon, RECORD_MENU } from './RecordIcons'
import { useRecordCounts } from '../lib/recordCounts'

/** 아래 '기록' 탭을 한 번 더 누르면 위로 펼쳐지는 메뉴 (PC에서는 왼쪽 메뉴 옆) */
export default function RecordMenu({ anchor, onClose }: { anchor: DOMRect; onClose: () => void }) {
  const { pathname } = useLocation()
  const c = useRecordCounts()
  const sub = { journal: c.entries != null ? `${c.entries}개` : '', places: c.want ? `가볼 곳 ${c.want}` : '', trips: c.trip ?? '' } as Record<string, string>
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onClose])
  const mobile = window.matchMedia('(max-width: 720px)').matches
  const style = mobile
    ? { left: Math.max(12, Math.min(window.innerWidth - 232, anchor.left + anchor.width / 2 - 110)), bottom: window.innerHeight - anchor.top + 12 }
    : { left: anchor.right + 10, top: anchor.top }
  // 탭바(.nav) 안에 두면 탭바 스타일·흐림 효과에 묶이므로 body에 붙임
  return createPortal(
    <>
      <div className="rec-menu-bg" onClick={onClose} />
      <div className="rec-menu" role="menu" style={style}>
        {RECORD_MENU.map((m) => {
          const on = m.end ? pathname === m.to : pathname === m.to || pathname.startsWith(m.to + '/')
          return (
            <Link key={m.key} to={m.to} role="menuitem" className={`${m.key} ${on ? 'on' : ''}`} onClick={onClose}>
              <RecordIcon name={m.key} />
              <span className="rec-menu-label">{m.label}</span>
              <small>{sub[m.key]}</small>
            </Link>
          )
        })}
      </div>
    </>,
    document.body,
  )
}
