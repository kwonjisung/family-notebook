import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useFamily, useRows } from '../lib/app'
import { fmt, today } from '../lib/dates'
import type { Anniversary, EventKind, FamilyEvent, Person, Trip } from '../lib/types'
import { Field, Modal, PageHeader, clean } from '../components/ui'

export const KIND_LABEL: Record<EventKind, { label: string; icon: string }> = {
  event: { label: '행사', icon: '🎉' },
  plan: { label: '일정', icon: '📌' },
  hospital: { label: '병원', icon: '🏥' },
  school: { label: '학교', icon: '🎒' },
  etc: { label: '기타', icon: '📎' },
}

/** 달력에 그릴 항목: 직접 넣은 일정 + 생일 + 기념일 + 여행 */
export type CalItem = { key: string; date: string; title: string; icon: string; event?: FamilyEvent; link?: string }

const pad = (n: number) => String(n).padStart(2, '0')
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

function eachDay(from: string, to: string) {
  const out: string[] = []
  const d = new Date(from + 'T00:00:00'); const end = new Date(to + 'T00:00:00')
  for (let i = 0; d <= end && i < 60; i++) { out.push(ymd(d)); d.setDate(d.getDate() + 1) }
  return out
}

/** 주어진 기간 안의 모든 달력 항목 */
export function useCalendarItems() {
  const events = useRows<FamilyEvent>('events', { order: 'start_date', ascending: true })
  const people = useRows<Person>('people').rows
  const annivs = useRows<Anniversary>('anniversaries').rows
  const trips = useRows<Trip>('trips').rows

  const itemsBetween = (from: string, to: string): CalItem[] => {
    const out: CalItem[] = []
    for (const e of events.rows) {
      for (const day of eachDay(e.start_date, e.end_date && e.end_date > e.start_date ? e.end_date : e.start_date)) {
        if (day >= from && day <= to) out.push({ key: `e${e.id}${day}`, date: day, title: e.title, icon: KIND_LABEL[e.kind]?.icon ?? '📌', event: e })
      }
    }
    const years = [...new Set([from.slice(0, 4), to.slice(0, 4)])]
    const yearly = (date: string) => years.map((y) => `${y}${date.slice(4)}`).filter((d) => d >= from && d <= to)
    for (const p of people) if (p.birthday) for (const d of yearly(p.birthday))
      out.push({ key: `p${p.id}${d}`, date: d, title: `${p.name} 생일${p.birthday_lunar ? '(음력)' : ''}`, icon: '🎂', link: '/people' })
    for (const a of annivs) for (const d of a.yearly ? yearly(a.date) : [a.date].filter((d) => d >= from && d <= to))
      out.push({ key: `a${a.id}${d}`, date: d, title: a.title, icon: '💝', link: '/people' })
    for (const t of trips) if (t.start_date) for (const d of eachDay(t.start_date, t.end_date ?? t.start_date))
      if (d >= from && d <= to) out.push({ key: `t${t.id}${d}`, date: d, title: t.title, icon: '✈️', link: `/trips/${t.id}` })
    return out.sort((a, b) => a.date.localeCompare(b.date) || (a.event?.time ?? '').localeCompare(b.event?.time ?? ''))
  }
  return { itemsBetween, reload: events.reload, people }
}

type Draft = Omit<FamilyEvent, 'id' | 'family_id'> & { id?: string }
const blank = (date: string): Draft => ({ title: '', kind: 'event', start_date: date, end_date: null, time: null, location: null, person_ids: [], notes: null })

export default function CalendarPage() {
  const family = useFamily()
  const { itemsBetween, reload, people } = useCalendarItems()
  const [month, setMonth] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1) })
  const [selected, setSelected] = useState(today())
  const [edit, setEdit] = useState<Draft | null>(null)
  const names = useMemo(() => new Map(people.map((p) => [p.id, p.name])), [people])

  // 6주 달력 (일요일 시작)
  const start = new Date(month); start.setDate(1 - month.getDay())
  const days = Array.from({ length: 42 }, (_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return d })
  const from = ymd(days[0]); const to = ymd(days[41])
  const items = itemsBetween(from, to)
  const byDay = new Map<string, CalItem[]>()
  for (const it of items) byDay.set(it.date, [...(byDay.get(it.date) ?? []), it])
  const dayItems = byDay.get(selected) ?? []

  const upcomingTo = ymd(new Date(Date.now() + 30 * 86400000))
  const upcoming = itemsBetween(today(), upcomingTo).filter((i, idx, arr) => arr.findIndex((x) => x.title === i.title && x.icon === i.icon) === idx)

  const save = async () => {
    if (!edit) return
    const { id, ...rest } = edit
    const row = clean({ ...rest, family_id: family.id })
    const { error } = id ? await supabase.from('events').update(row).eq('id', id) : await supabase.from('events').insert(row)
    if (error) return alert(error.message.includes('events') ? `일정 테이블이 없습니다. README의 "일정 기능 추가" SQL을 실행해주세요.\n${error.message}` : error.message)
    setEdit(null); reload()
  }
  const remove = async (id: string) => {
    if (!confirm('일정을 삭제할까요?')) return
    await supabase.from('events').delete().eq('id', id); setEdit(null); reload()
  }

  const shift = (n: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + n, 1))

  return (
    <div>
      <PageHeader title="가족 일정" action={<button onClick={() => setEdit(blank(selected))}>+ 일정</button>} />

      <div className="cal-head">
        <button className="ghost" onClick={() => shift(-1)}>◀</button>
        <strong>{month.getFullYear()}년 {month.getMonth() + 1}월</strong>
        <button className="ghost" onClick={() => shift(1)}>▶</button>
        <button className="ghost" onClick={() => { const d = new Date(); setMonth(new Date(d.getFullYear(), d.getMonth(), 1)); setSelected(today()) }}>오늘</button>
      </div>
      <div className="cal">
        {['일', '월', '화', '수', '목', '금', '토'].map((w) => <div key={w} className="cal-w">{w}</div>)}
        {days.map((d) => {
          const key = ymd(d)
          const list = byDay.get(key) ?? []
          return (
            <button key={key} type="button"
              className={`cal-d ${d.getMonth() !== month.getMonth() ? 'out' : ''} ${key === today() ? 'today' : ''} ${key === selected ? 'sel' : ''} ${d.getDay() === 0 ? 'sun' : ''}`}
              onClick={() => setSelected(key)} onDoubleClick={() => setEdit(blank(key))}>
              <span className="n">{d.getDate()}</span>
              <span className="cal-items">
                {list.slice(0, 3).map((it) => <span key={it.key} className="cal-item">{it.icon}<em>{it.title}</em></span>)}
                {list.length > 3 && <span className="hint">+{list.length - 3}</span>}
              </span>
            </button>
          )
        })}
      </div>

      <section className="card">
        <div className="page-header"><h2>{fmt(selected)}</h2><button className="secondary" onClick={() => setEdit(blank(selected))}>+ 이 날 일정</button></div>
        <ItemList items={dayItems} names={names} onEdit={(e) => setEdit({ ...e })} empty="이 날은 일정이 없습니다." />
      </section>

      <section className="card">
        <h2>앞으로 30일</h2>
        <ItemList items={upcoming} names={names} onEdit={(e) => setEdit({ ...e })} showDate empty="다가오는 일정이 없습니다." />
      </section>

      {edit && (
        <Modal title={edit.id ? '일정 수정' : '새 일정'} onClose={() => setEdit(null)}>
          <Field label="제목"><input value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} placeholder="할머니 칠순 잔치, 아이 예방접종…" /></Field>
          <Field label="종류">
            <div className="chips">
              {(Object.keys(KIND_LABEL) as EventKind[]).map((k) => (
                <button type="button" key={k} className={`chip ${edit.kind === k ? 'on' : ''}`} onClick={() => setEdit({ ...edit, kind: k })}>
                  {KIND_LABEL[k].icon} {KIND_LABEL[k].label}
                </button>
              ))}
            </div>
          </Field>
          <div className="row">
            <Field label="날짜"><input type="date" value={edit.start_date} onChange={(e) => setEdit({ ...edit, start_date: e.target.value })} /></Field>
            <Field label="끝나는 날 (선택)"><input type="date" value={edit.end_date ?? ''} onChange={(e) => setEdit({ ...edit, end_date: e.target.value || null })} /></Field>
          </div>
          <div className="row">
            <Field label="시간"><input type="time" value={edit.time ?? ''} onChange={(e) => setEdit({ ...edit, time: e.target.value || null })} /></Field>
            <Field label="장소"><input value={edit.location ?? ''} onChange={(e) => setEdit({ ...edit, location: e.target.value || null })} /></Field>
          </div>
          <Field label="참석하는 사람">
            <div className="chips">
              {people.map((p) => (
                <button type="button" key={p.id} className={`chip ${edit.person_ids.includes(p.id) ? 'on' : ''}`}
                  onClick={() => setEdit({ ...edit, person_ids: edit.person_ids.includes(p.id) ? edit.person_ids.filter((x) => x !== p.id) : [...edit.person_ids, p.id] })}>
                  {p.name}
                </button>
              ))}
              {!people.length && <span className="hint">가족 탭에서 구성원을 먼저 추가하면 선택할 수 있어요.</span>}
            </div>
          </Field>
          <Field label="메모 (준비물, 연락처, 회비 등)"><textarea value={edit.notes ?? ''} onChange={(e) => setEdit({ ...edit, notes: e.target.value || null })} /></Field>
          <div className="actions">
            {edit.id && <button className="danger" onClick={() => remove(edit.id!)}>삭제</button>}
            <button disabled={!edit.title || !edit.start_date} onClick={save}>저장</button>
          </div>
        </Modal>
      )}
    </div>
  )
}

export function ItemList({ items, names, onEdit, showDate, empty }: {
  items: CalItem[]; names: Map<string, string>; onEdit?: (e: FamilyEvent) => void; showDate?: boolean; empty: string
}) {
  if (!items.length) return <p className="hint">{empty}</p>
  return (
    <ul className="list">
      {items.map((it) => {
        const e = it.event
        const body = (
          <span>
            {showDate && <span className="hint">{fmt(it.date)} </span>}
            {it.icon} <strong>{it.title}</strong>
            {e?.time && <span className="hint"> · {e.time}</span>}
            {e?.location && <span className="hint"> · 📍{e.location}</span>}
            {!!e?.person_ids.length && <span className="hint"> · {e.person_ids.map((id) => names.get(id)).filter(Boolean).join(', ')}</span>}
            {e?.notes && <span className="hint block">{e.notes}</span>}
          </span>
        )
        return (
          <li key={it.key} onClick={() => e && onEdit?.(e)}>
            {it.link ? <Link to={it.link}>{body}</Link> : body}
          </li>
        )
      })}
    </ul>
  )
}
