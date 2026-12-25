/**
 * 우리집 › 할일 › 반복 관리 (/routine): 가습기·화장실 청소처럼 주기마다 하는 일.
 * 마지막으로 한 날부터 막대가 차오르고, 주기를 넘기면 빨간색. "했어요"를 누르면 오늘부터 다시 셈.
 */
import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { useFamily } from '../lib/app'
import { localToday, routineStatus, useRoutines, type Routine } from '../lib/routines'
import { Field, Modal, PageHeader } from '../components/ui'
import TodoTabs from '../components/TodoTabs'
import { RoutineBar, RoutineUndo } from '../components/RoutineParts'

type Draft = { id?: string; title: string; icon: string; days: string; last: string }

const PRESETS = [
  { icon: '💧', title: '가습기 청소', days: 3 },
  { icon: '🚽', title: '화장실 청소', days: 7 },
  { icon: '🛏️', title: '침구 세탁', days: 14 },
  { icon: '🌀', title: '필터 청소', days: 30 },
]
const DAYS = [[3, '3일'], [7, '1주'], [14, '2주'], [30, '한 달'], [90, '석 달']] as const

export default function Routines() {
  const family = useFamily()
  const { rows, loading, reload, markDone, undo, undoDone } = useRoutines()
  const [edit, setEdit] = useState<Draft | null>(null)

  const blank = (p?: (typeof PRESETS)[number]): Draft => ({ title: p?.title ?? '', icon: p?.icon ?? '🧹', days: String(p?.days ?? 7), last: localToday() })
  const open = (r: Routine) => setEdit({ id: r.id, title: r.title, icon: r.icon ?? '', days: String(r.interval_days), last: r.last_done_on })
  const presets = PRESETS.filter((p) => !rows.some((r) => r.title === p.title))

  const days = Number(edit?.days)
  const valid = !!edit && !!edit.title.trim() && Number.isInteger(days) && days >= 1 && days <= 3650 && !!edit.last && edit.last <= localToday()

  const save = async () => {
    if (!edit || !valid) return
    const v = { title: edit.title.trim(), icon: edit.icon.trim() || null, interval_days: days, last_done_on: edit.last }
    const { error } = edit.id
      ? await supabase.from('routines').update(v).eq('id', edit.id)
      : await supabase.from('routines').insert({ ...v, family_id: family.id })
    if (error) return alert(error.message)
    setEdit(null); reload()
  }

  const remove = async () => {
    if (!edit?.id || !confirm(`"${edit.title}"을(를) 지울까요?`)) return
    const { error } = await supabase.from('routines').delete().eq('id', edit.id)
    if (error) return alert(error.message)
    setEdit(null); reload()
  }

  return (
    <div className="todos">
      <TodoTabs />
      <PageHeader title="🔁 반복 관리" action={<button onClick={() => setEdit(blank())}>+ 추가</button>} />

      {rows.length > 0 && (
        <div className="card">
          <ul className="todo-list">
            {rows.map((r) => {
              const s = routineStatus(r)
              return (
                <li key={r.id} className="rt-item">
                  <button className="rt-body" onClick={() => open(r)}>
                    <span className="rt-head"><b>{r.icon} {r.title}</b><span className={`todo-due ${s.cls}`}>{s.label}</span></span>
                    <RoutineBar r={r} />
                    <small className="hint">{s.ago} · {r.interval_days}일마다</small>
                  </button>
                  <button className="rt-done" aria-label={`${r.title} 했어요`} onClick={() => markDone(r)}>했어요</button>
                </li>
              )
            })}
          </ul>
        </div>
      )}

      {!loading && presets.length > 0 && (
        <div className="card">
          <p className="hint rt-tip">{rows.length ? '이런 것도 넣어 보세요' : '주기를 정해 두면 막대가 차오르고, 주기를 넘기면 빨간색으로 알려 줘요. 자주 쓰는 것부터 골라 보세요.'}</p>
          <div className="chips">
            {presets.map((p) => <button key={p.title} className="chip" onClick={() => setEdit(blank(p))}>{p.icon} {p.title}</button>)}
          </div>
        </div>
      )}

      <RoutineUndo undo={undo} onUndo={undoDone} />

      {edit && (
        <Modal title={edit.id ? '반복 관리 수정' : '새 반복 관리'} onClose={() => setEdit(null)}>
          <div className="row">
            <Field label="이름"><input value={edit.title} placeholder="예: 가습기 청소" onChange={(e) => setEdit({ ...edit, title: e.target.value })} /></Field>
            <Field label="아이콘"><input value={edit.icon} maxLength={8} onChange={(e) => setEdit({ ...edit, icon: e.target.value })} /></Field>
          </div>
          <Field label="며칠마다"><input type="number" inputMode="numeric" min={1} max={3650} value={edit.days} onChange={(e) => setEdit({ ...edit, days: e.target.value })} /></Field>
          <div className="chips rt-days">
            {DAYS.map(([n, label]) => <button type="button" key={n} className={`chip ${days === n ? 'on' : ''}`} onClick={() => setEdit({ ...edit, days: String(n) })}>{label}</button>)}
          </div>
          <Field label="마지막으로 한 날"><input type="date" max={localToday()} value={edit.last} onChange={(e) => setEdit({ ...edit, last: e.target.value })} /></Field>
          <div className="actions">
            {edit.id && <button className="danger" onClick={remove}>삭제</button>}
            <button disabled={!valid} onClick={save}>저장</button>
          </div>
        </Modal>
      )}
    </div>
  )
}
