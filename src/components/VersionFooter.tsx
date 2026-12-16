import { useRef, useState } from 'react'
import { APP_VERSION, DEV_BUILD, HISTORY, PROJECT_NO, devLabel } from '../version'
import { Modal } from './ui'

/** 화면 맨 아래 버전 표시. 세 번 연속 누르면 버전 기록이 열립니다 */
export default function VersionFooter() {
  const [open, setOpen] = useState(false)
  const clicks = useRef<number[]>([])
  const onClick = () => {
    const now = Date.now()
    clicks.current = [...clicks.current.filter((t) => now - t < 800), now]
    if (clicks.current.length >= 3) { clicks.current = []; setOpen(true) }
  }
  return (
    <>
      <footer className="version no-print" onClick={onClick}>
        가족수첩 v{APP_VERSION} {PROJECT_NO} <span className="dev">{devLabel(DEV_BUILD)}</span>
      </footer>
      {open && (
        <Modal title={`버전 기록 · v${APP_VERSION} ${PROJECT_NO}`} onClose={() => setOpen(false)}>
          <ul className="history">
            {HISTORY.map((h) => (
              <li key={h.dev}>
                <div><strong>{devLabel(h.dev)}</strong> <span className="hint">{h.date}</span></div>
                <ul>{h.changes.map((c) => <li key={c}>{c}</li>)}</ul>
              </li>
            ))}
          </ul>
        </Modal>
      )}
    </>
  )
}
