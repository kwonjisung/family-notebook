/**
 * 우리집 › D-day (/dday): 날짜를 넣으면 다가오는 날은 D-N, 지난 날은 D+N으로 표시
 * - "그날을 1일로 세기": 태어난 날·사귄 날처럼 당일을 1일째로 (D+N 대신 "N일째")
 * - 홈 고정: 홈 D-day 위젯에 이 항목을 보여줌
 */
import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useFamily, useRows } from '../lib/app'
import { fmt, today } from '../lib/dates'
import { Empty, Field, Modal, PageHeader } from '../components/ui'

export type Dday = { id: string; family_id: string; title: string; date: string; icon: string | null; count_from_one: boolean; pinned: boolean }
const ICONS = ['📌', '🎂', '💍', '💝', '👶', '🎓', '✈️', '🏠', '🚗', '🏥', '📚', '🎉']

const diffDays = (d: string) => Math.round((new Date(d + 'T00:00:00').getTime() - new Date(today() + 'T00:00:00').getTime()) / 86400000)

/** 큰 글자 표시: D-12 / D-Day / D+30 (1일부터 세기면 "31일째") */
export function ddayLabel(x: Pick<Dday, 'date' | 'count_from_one'>) {
  const n = diffDays(x.date)
  if (n > 0) return `D-${n}`
  if (n === 0) return x.count_from_one ? '1일째' : 'D-Day'
  return x.count_from_one ? `${(-n + 1).toLocaleString('ko-KR')}일째` : `D+${(-n).toLocaleString('ko-KR')}`
}
/** 작은 설명: 100일·1주년 같은 다음 기념 */
function milestone(x: Dday) {
  const n = diffDays(x.date)
  if (n >= 0) return ''
  const passed = -n + (x.count_from_one ? 1 : 0)
  const steps = [100, 200, 300, 500, 1000, 1500, 2000, 3000, 5000, 10000]
  const next = steps.find((s) => s > passed)
  const d0 = new Date(x.date + 'T00:00:00')
  const years = new Date().getFullYear() - d0.getFullYear()
  const nextYear = new Date(d0); nextYear.setFullYear(d0.getFullYear() + years + (new Date(new Date().getFullYear(), d0.getMonth(), d0.getDate()) < new Date(today() + 'T00:00:00') ? 1 : 0))
  const yLeft = diffDays(nextYear.toISOString().slice(0, 10))
  const yN = nextYear.getFullYear() - d0.getFullYear()
  const parts = []
  if (next) parts.push(`${next}일까지 ${next - passed}일`)
  if (yN > 0) parts.push(`${yN}주년까지 ${yLeft}일`)
  return parts.join(' · ')
}

type Draft = { id?: string; title: string; date: string; icon: string; count_from_one: boolean; pinned: boolean }

export default function Ddays() {
  const family = useFamily()
  const { rows, loading, reload } = useRows<Dday>('ddays', { order: 'date', ascending: true })
  const [edit, setEdit] = useState<Draft | null>(null)
  const [params, setParams] = useSearchParams()
  const blank = (): Draft => ({ title: '', date: today(), icon: '📌', count_from_one: false, pinned: !rows.length })

  // 홈 + 메뉴에서 /dday?new=1 로 오면 목록을 읽은 뒤 바로 새 D-day 입력 창 (첫 D-day면 홈 고정)
  useEffect(() => {
    if (loading || params.get('new') !== '1') return
    setEdit(blank())
    setParams({}, { replace: true })
  }, [params, loading]) // eslint-disable-line react-hooks/exhaustive-deps

  const upcoming = rows.filter((r) => diffDays(r.date) >= 0).sort((a, b) => a.date.localeCompare(b.date))
  const past = rows.filter((r) => diffDays(r.date) < 0).sort((a, b) => b.date.localeCompare(a.date))

  const save = async () => {
    if (!edit || !edit.title.trim() || !edit.date) return
    const row = { family_id: family.id, title: edit.title.trim(), date: edit.date, icon: edit.icon, count_from_one: edit.count_from_one, pinned: edit.pinned }
    // 홈 고정은 하나만
    if (edit.pinned) await supabase.from('ddays').update({ pinned: false }).eq('family_id', family.id).neq('id', edit.id ?? '00000000-0000-0000-0000-000000000000')
    const { error } = edit.id ? await supabase.from('ddays').update(row).eq('id', edit.id) : await supabase.from('ddays').insert(row)
    if (error) return alert(error.message)
    setEdit(null); reload()
  }
  const remove = async () => {
    if (!edit?.id || !confirm('지울까요?')) return
    await supabase.from('ddays').delete().eq('id', edit.id); setEdit(null); reload()
  }
  const open = (r: Dday) => setEdit({ id: r.id, title: r.title, date: r.date, icon: r.icon ?? '📌', count_from_one: r.count_from_one, pinned: r.pinned })

  const card = (r: Dday) => {
    const n = diffDays(r.date)
    return (
      <button key={r.id} className={`dday-card ${n > 0 ? 'future' : n === 0 ? 'today' : 'past'}`} onClick={() => open(r)}>
        <span className="dday-icon">{r.icon ?? '📌'}</span>
        <span className="dday-text"><b>{r.title}{r.pinned && <small className="hint"> 📍홈</small>}</b><small className="hint">{fmt(r.date)}{milestone(r) ? ` · ${milestone(r)}` : ''}</small></span>
        <span className="dday-num">{ddayLabel(r)}</span>
      </button>
    )
  }

  return (
    <div>
      <PageHeader title="⏳ D-day" action={<button onClick={() => setEdit(blank())}>+ D-day</button>} />
      {!rows.length && <Empty>시험, 이사, 출산 예정일처럼 다가오는 날이나, 결혼한 날·태어난 날처럼 지난 날을 넣어 보세요. 다가오는 날은 D-N, 지난 날은 D+N으로 보여줘요.</Empty>}
      {upcoming.length > 0 && <><h3 className="home-title">다가오는 날</h3><div className="dday-list">{upcoming.map(card)}</div></>}
      {past.length > 0 && <><h3 className="home-title">지난 날</h3><div className="dday-list">{past.map(card)}</div></>}

      {edit && (
        <Modal title={edit.id ? 'D-day 수정' : '새 D-day'} onClose={() => setEdit(null)}>
          <Field label="이름"><input value={edit.title} autoFocus placeholder="예: 이사, 결혼한 날, 리안이 태어난 날" onChange={(e) => setEdit({ ...edit, title: e.target.value })} /></Field>
          <Field label="날짜"><input type="date" value={edit.date} onChange={(e) => setEdit({ ...edit, date: e.target.value })} /></Field>
          {edit.date && <p className="dday-preview">{ddayLabel(edit)}</p>}
          <Field label="아이콘"><div className="chips">{ICONS.map((i) => <button type="button" key={i} className={`chip ${edit.icon === i ? 'on' : ''}`} onClick={() => setEdit({ ...edit, icon: i })}>{i}</button>)}</div></Field>
          <label className="check"><input type="checkbox" checked={edit.count_from_one} onChange={(e) => setEdit({ ...edit, count_from_one: e.target.checked })} /> 그날을 1일로 세기 (예: 태어난 날 → "100일째")</label>
          <label className="check"><input type="checkbox" checked={edit.pinned} onChange={(e) => setEdit({ ...edit, pinned: e.target.checked })} /> 홈 D-day 위젯에 보이기</label>
          <div className="actions">
            {edit.id && <button className="danger" onClick={remove}>삭제</button>}
            <button disabled={!edit.title.trim() || !edit.date} onClick={save}>저장</button>
          </div>
        </Modal>
      )}
    </div>
  )
}
