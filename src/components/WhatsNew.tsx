import { useEffect, useState } from 'react'
import { APP_VERSION, DEV_BUILD, HISTORY, devLabel, versionOf } from '../version'
import { Modal } from './ui'

/** 이 기기에서 마지막으로 본 업데이트 번호 */
const KEY = 'fn.seenDev'
/** 한 번에 보여 줄 업데이트 묶음 수 (오래 안 들어왔을 때 너무 길어지지 않게) */
const MAX = 5

/**
 * 업데이트 소식: 새 버전(DEV_BUILD)이 배포된 뒤 처음 열면 한 번만 팝업으로 바뀐 점을 보여 줍니다.
 * '확인했어요'나 닫기를 누르면 이 기기에 기록되어 다음부터는 뜨지 않습니다.
 */
export default function WhatsNew() {
  const [seen, setSeen] = useState<number | null>(null)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    let raw: string | null = null
    try { raw = localStorage.getItem(KEY) } catch { /* 저장소를 못 쓰면 띄우지 않음 */ return }
    const n = raw == null ? DEV_BUILD - 1 : Number(raw) // 처음이면 최신 소식 1개만
    if (Number.isFinite(n) && n < DEV_BUILD) { setSeen(n); setOpen(true) }
  }, [])

  if (!open || seen == null) return null
  const items = HISTORY.filter((h) => h.dev > seen).slice(0, MAX)
  const close = () => {
    try { localStorage.setItem(KEY, String(DEV_BUILD)) } catch { /* 무시 */ }
    setOpen(false)
  }

  return (
    <Modal title="🎉 새로 바뀐 점" onClose={close}>
      <p className="hint whats-new-sub">가족수첩이 업데이트됐어요 · v{APP_VERSION} {devLabel(DEV_BUILD)}</p>
      <ul className="history whats-new">
        {items.map((h) => (
          <li key={h.dev}>
            <div><strong>v{versionOf(h.dev)}</strong> <span className="hint">{h.date} · {devLabel(h.dev)}</span></div>
            <ul>{h.changes.map((c) => <li key={c}>{c}</li>)}</ul>
          </li>
        ))}
      </ul>
      <p className="hint whats-new-sub">지난 기록은 화면 맨 아래 버전을 세 번 누르면 볼 수 있어요.</p>
      <button className="block" onClick={close}>확인했어요</button>
    </Modal>
  )
}
