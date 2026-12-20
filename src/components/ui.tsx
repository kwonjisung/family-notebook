import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'

/** 팝업. 왼쪽 메뉴처럼 blur·transform이 걸린 칸 안에서 열어도 화면 전체에 뜨도록 body에 바로 붙입니다. */
export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return createPortal(
    <div className="modal-bg" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <header><h2>{title}</h2><button className="ghost" onClick={onClose} aria-label="닫기">✕</button></header>
        {children}
      </div>
    </div>,
    document.body,
  )
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="field"><span>{label}</span>{children}</label>
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="empty">{children}</p>
}

export function PageHeader({ title, action }: { title: string; action?: ReactNode }) {
  return <div className="page-header"><h1>{title}</h1>{action}</div>
}

/** 빈 문자열을 null로 바꿔서 DB에 저장 */
export function clean<T extends Record<string, unknown>>(o: T): T {
  return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v === '' ? null : v])) as T
}
