import { createPortal } from 'react-dom'
import { routineStatus, type Routine } from '../lib/routines'

/** 마지막으로 한 날부터 차오르는 막대. 주기를 넘기면 빨간색 */
export function RoutineBar({ r }: { r: Routine }) {
  const s = routineStatus(r)
  return (
    <div className="rt-bar" role="progressbar" aria-label={r.title} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(s.pct)} aria-valuetext={s.label}>
      <i className={s.cls} style={{ width: `${s.pct}%` }} />
    </div>
  )
}

/** 잘못 눌렀을 때 되돌리기. 위젯의 blur 안에 갇히지 않게 body에 붙임 */
export function RoutineUndo({ undo, onUndo }: { undo: Routine | null; onUndo: () => void }) {
  if (!undo) return null
  return createPortal(
    <div className="todo-toast rt-toast" role="status">✓ {undo.title} 했어요 <button className="ghost" onClick={onUndo}>되돌리기</button></div>,
    document.body,
  )
}
