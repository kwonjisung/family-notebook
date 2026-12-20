import { useRef, useState } from 'react'
import { APP_VERSION, DEV_BUILD, HISTORY, PROJECT_NO, devLabel, versionOf } from '../version'
import { Modal } from './ui'

/**
 * 버전 표시 (버전 · 프로젝트 번호 · 개발 번호). 세 번 연속 누르면 버전 기록이 열립니다.
 * place="nav": PC 왼쪽 메뉴 맨 아래, place="main": 휴대폰 화면 맨 아래 (CSS로 화면 크기에 따라 하나만 보임)
 */
export default function VersionFooter({ place = 'main' }: { place?: 'main' | 'nav' }) {
  const [open, setOpen] = useState(false)
  const clicks = useRef<number[]>([])
  const onClick = () => {
    const now = Date.now()
    clicks.current = [...clicks.current.filter((t) => now - t < 800), now]
    if (clicks.current.length >= 3) { clicks.current = []; setOpen(true) }
  }
  return (
    <>
      <footer className={`version no-print version-${place}`} onClick={onClick} title="세 번 누르면 버전 기록">
        {place === 'nav'
          ? <><span>v{APP_VERSION} · {PROJECT_NO}</span><span className="dev">{devLabel(DEV_BUILD)}</span></>
          : <>가족수첩 v{APP_VERSION} {PROJECT_NO} <span className="dev">{devLabel(DEV_BUILD)}</span></>}
      </footer>
      {open && (
        <Modal title={`버전 기록 · v${APP_VERSION} ${PROJECT_NO}`} onClose={() => setOpen(false)}>
          <ul className="history">
            {HISTORY.map((h) => (
              <li key={h.dev}>
                <div><strong>v{versionOf(h.dev)}</strong> <span className="hint">{h.date} · {devLabel(h.dev)}</span></div>
                <ul>{h.changes.map((c) => <li key={c}>{c}</li>)}</ul>
              </li>
            ))}
          </ul>
        </Modal>
      )}
    </>
  )
}
