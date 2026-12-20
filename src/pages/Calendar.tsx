import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useFamily, useRows } from '../lib/app'
import { fmt, today } from '../lib/dates'
import { annivTitle, type Anniversary, type EventKind, type FamilyEvent, type Person, type Trip, type TripItem } from '../lib/types'
import { Field, Modal, PageHeader, clean } from '../components/ui'

export type DraftKind = EventKind | 'trip'
export const KIND_LABEL: Record<DraftKind, { label: string; icon: string }> = {
  trip: { label: '여행', icon: '✈️' },
  event: { label: '행사', icon: '🎉' },
  plan: { label: '일정', icon: '📌' },
  hospital: { label: '병원', icon: '🏥' },
  school: { label: '학교', icon: '🎒' },
  etc: { label: '기타', icon: '📎' },
}

/** 달력에 그릴 항목: 직접 넣은 일정 + 생일 + 기념일 + 여행 */
export type CalItem = {
  key: string; date: string; title: string; icon: string; link?: string
  event?: FamilyEvent; trip?: Trip; sub?: TripItem; time?: string | null
}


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
  const tripsQ = useRows<Trip>('trips')
  const trips = tripsQ.rows

  const itemsBetween = (from: string, to: string): CalItem[] => {
    const out: CalItem[] = []
    for (const e of events.rows) {
      for (const day of eachDay(e.start_date, e.end_date && e.end_date > e.start_date ? e.end_date : e.start_date)) {
        if (day >= from && day <= to) out.push({ key: `e${e.id}${day}`, date: day, title: e.title, icon: KIND_LABEL[e.kind]?.icon ?? '📌', event: e, time: e.time })
      }
    }
    const years = [...new Set([from.slice(0, 4), to.slice(0, 4)])]
    const yearly = (date: string) => years.map((y) => `${y}${date.slice(4)}`).filter((d) => d >= from && d <= to)
    for (const p of people) if (p.birthday) for (const d of yearly(p.birthday))
      out.push({ key: `p${p.id}${d}`, date: d, title: `${p.name} 생일${p.birthday_lunar ? '(음력)' : ''}`, icon: '🎂', link: '/people' })
    for (const a of annivs) for (const d of a.yearly ? yearly(a.date) : [a.date].filter((d) => d >= from && d <= to))
      out.push({ key: `a${a.id}${d}`, date: d, title: annivTitle(a, d), icon: '💝', link: '/people' })
    for (const t of trips) if (t.start_date) for (const d of eachDay(t.start_date, t.end_date ?? t.start_date))
      if (d >= from && d <= to) out.push({ key: `t${t.id}${d}`, date: d, title: t.title, icon: '✈️', trip: t })
    // 여행 안의 세부 계획(일정·숙소·교통 등)은 달력에 넣지 않음. 여행 하나로만 표시하고 세부는 여행 상세에서 본다
    // 여행(기간) → 하루 종일 일정 → 시간 있는 일정 순
    const rank = (x: CalItem) => (x.trip && !x.sub ? 0 : x.time ? 2 : 1)
    return out.sort((a, b) => a.date.localeCompare(b.date) || rank(a) - rank(b) || (a.time ?? '').localeCompare(b.time ?? ''))
  }
  const reload = () => { events.reload(); tripsQ.reload() }
  return { itemsBetween, reload, people }
}

/** 일정과 여행을 한 화면에서 편집하기 위한 공통 입력값. source는 원래 저장된 곳 */
type Draft = Omit<FamilyEvent, 'id' | 'family_id' | 'kind'> & { id?: string; kind: DraftKind; source?: 'event' | 'trip' }
const blank = (date: string): Draft => ({ title: '', kind: 'event', start_date: date, end_date: null, time: null, location: null, person_ids: [], notes: null })
const fromEvent = (e: FamilyEvent): Draft => ({ ...e, source: 'event' })
const fromTrip = (t: Trip): Draft => ({
  id: t.id, source: 'trip', kind: 'trip', title: t.title, start_date: t.start_date ?? today(), end_date: t.end_date,
  time: null, location: t.destination, person_ids: t.person_ids ?? [], notes: t.notes,
})
export const draftOf = (it: CalItem): Draft | null => (it.sub ? null : it.event ? fromEvent(it.event) : it.trip ? fromTrip(it.trip) : null)

export default function CalendarPage() {
  const family = useFamily()
  const { itemsBetween, reload, people } = useCalendarItems()
  const [month, setMonth] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1) })
  const [selected, setSelected] = useState(today())
  const [edit, setEdit] = useState<Draft | null>(null)
  const nav = useNavigate()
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

  const save = async (openTrip = false) => {
    if (!edit) return
    const { id, source, kind, ...rest } = edit
    const isTrip = kind === 'trip'
    const target = isTrip ? 'trip' : 'event'
    // 종류를 여행 ↔ 일반 일정으로 바꾸면 원래 자리에서 지우고 새로 만든다
    const sameTable = id && source === target
    let newId = id
    if (isTrip) {
      const row = clean({ title: rest.title, destination: rest.location, start_date: rest.start_date, end_date: rest.end_date ?? rest.start_date,
        notes: rest.notes, person_ids: rest.person_ids, family_id: family.id })
      const write = (r: typeof row) => sameTable
        ? supabase.from('trips').update(r).eq('id', id).select('id').single()
        : supabase.from('trips').insert(r).select('id').single()
      let res = await write(row)
      // DB에 '함께 가는 사람' 칸이 아직 없으면(004 SQL 미실행) 그 칸만 빼고 저장
      if (res.error?.message.includes('person_ids')) {
        const { person_ids: _omit, ...rest2 } = row; void _omit
        res = await write(rest2 as typeof row)
      }
      if (res.error) return alert(res.error.message)
      newId = res.data.id
    } else {
      const row = clean({ ...rest, kind, family_id: family.id })
      const res = sameTable ? await supabase.from('events').update(row).eq('id', id) : await supabase.from('events').insert(row)
      if (res.error) return alert(res.error.message)
    }
    if (id && !sameTable) await supabase.from(source === 'trip' ? 'trips' : 'events').delete().eq('id', id)
    setEdit(null); reload()
    if (isTrip && openTrip && newId) nav(`/trips/${newId}`)
  }
  const remove = async (d: Draft) => {
    if (!confirm(d.source === 'trip' ? '여행과 그 안의 세부 계획을 모두 삭제할까요?' : '일정을 삭제할까요?')) return
    await supabase.from(d.source === 'trip' ? 'trips' : 'events').delete().eq('id', d.id!); setEdit(null); reload()
  }
  const open = (it: CalItem) => { const d = draftOf(it); if (d) setEdit(d); else if (it.link) nav(it.link) }

  // 달력에서 끌어서 여러 날 고르기 → 연속 일정 추가
  // 마우스: 누른 채 끌기. 터치: 0.3초 길게 누른 뒤 끌기(그냥 밀면 화면 스크롤)
  const calRef = useRef<HTMLDivElement>(null)
  const [range, setRange] = useState<{ a: string; b: string } | null>(null)
  const drag = useRef<{ id: number; a: string; b: string; active: boolean; timer?: number; x: number; y: number } | null>(null)
  const skipClick = useRef(false)
  const dayAt = (x: number, y: number) => (document.elementFromPoint(x, y)?.closest('[data-day]') as HTMLElement | null)?.dataset.day
  const rangeLo = range ? (range.a < range.b ? range.a : range.b) : ''
  const rangeHi = range ? (range.a < range.b ? range.b : range.a) : ''
  const endDrag = () => { const d = drag.current; if (d?.timer) clearTimeout(d.timer); drag.current = null; setRange(null) }
  const onDown = (e: React.PointerEvent, key: string) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    const d = { id: e.pointerId, a: key, b: key, active: e.pointerType === 'mouse', x: e.clientX, y: e.clientY, timer: undefined as number | undefined }
    if (!d.active) d.timer = window.setTimeout(() => {
      if (drag.current !== d) return
      d.active = true; setRange({ a: d.a, b: d.b }); navigator.vibrate?.(15)
    }, 300)
    drag.current = d
  }
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    if (!d.active) {
      // 길게 누르기 전에 손가락이 움직이면 스크롤로 보고 취소
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8) endDrag()
      return
    }
    const key = dayAt(e.clientX, e.clientY)
    if (key && key !== d.b) { d.b = key; setRange({ a: d.a, b: key }) }
  }
  const onUp = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    const lo = d.a < d.b ? d.a : d.b; const hi = d.a < d.b ? d.b : d.a
    const wasActive = d.active
    endDrag()
    if (wasActive && lo !== hi) {
      skipClick.current = true; setTimeout(() => { skipClick.current = false }, 0)
      setSelected(lo)
      setEdit({ ...blank(lo), end_date: hi })
    } else if (wasActive && e.pointerType !== 'mouse') {
      // 터치로 길게 누르고 그대로 떼면 그 날 일정 추가
      skipClick.current = true; setTimeout(() => { skipClick.current = false }, 0)
      setSelected(lo); setEdit(blank(lo))
    }
  }
  // 끄는 중에는 터치 스크롤을 막는다 (passive가 아닌 리스너가 필요해서 직접 붙임)
  useEffect(() => {
    const el = calRef.current
    if (!el) return
    const stop = (ev: TouchEvent) => { if (drag.current?.active) ev.preventDefault() }
    el.addEventListener('touchmove', stop, { passive: false })
    return () => el.removeEventListener('touchmove', stop)
  }, [])

  const shift = (n: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + n, 1))

  return (
    <div>
      <PageHeader title="가족 일정" action={<div className="row"><Link to="/trips" className="hint">✈️ 여행 목록</Link><button onClick={() => setEdit(blank(selected))}>+ 일정</button></div>} />

      <div className="cal-head">
        <button className="ghost" onClick={() => shift(-1)}>◀</button>
        <strong>{month.getFullYear()}년 {month.getMonth() + 1}월</strong>
        <button className="ghost" onClick={() => shift(1)}>▶</button>
        <button className="ghost" onClick={() => { const d = new Date(); setMonth(new Date(d.getFullYear(), d.getMonth(), 1)); setSelected(today()) }}>오늘</button>
      </div>
      <div className={`cal ${range ? 'dragging' : ''}`} ref={calRef}
        onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={endDrag} onContextMenu={(e) => e.preventDefault()}>
        {['일', '월', '화', '수', '목', '금', '토'].map((w) => <div key={w} className="cal-w">{w}</div>)}
        {days.map((d) => {
          const key = ymd(d)
          const list = byDay.get(key) ?? []
          return (
            <button key={key} type="button" data-day={key}
              className={`cal-d ${d.getMonth() !== month.getMonth() ? 'out' : ''} ${key === today() ? 'today' : ''} ${key === selected ? 'sel' : ''} ${d.getDay() === 0 ? 'sun' : ''} ${range && key >= rangeLo && key <= rangeHi ? 'rng' : ''}`}
              onPointerDown={(e) => onDown(e, key)}
              onClick={() => { if (skipClick.current) { skipClick.current = false; return } setSelected(key) }}
              onDoubleClick={() => setEdit(blank(key))}>
              <span className="n">{d.getDate()}</span>
              <span className="cal-items">
                {list.slice(0, 3).map((it) => <span key={it.key} className="cal-item">{it.icon}<em>{it.title}</em></span>)}
                {list.length > 3 && <span className="hint">+{list.length - 3}</span>}
              </span>
            </button>
          )
        })}
      </div>
      <p className="hint cal-tip">{range && rangeLo !== rangeHi ? `${fmt(rangeLo)} ~ ${fmt(rangeHi)} 선택 중` : '여러 날 일정: 달력에서 끌어서 고르기 (휴대폰은 길게 누른 뒤 끌기)'}</p>

      <section className="card">
        <div className="page-header"><h2>{fmt(selected)}</h2><button className="secondary" onClick={() => setEdit(blank(selected))}>+ 이 날 일정</button></div>
        <ItemList items={dayItems} names={names} onOpen={open} empty="이 날은 일정이 없습니다." />
      </section>

      <section className="card">
        <h2>앞으로 30일</h2>
        <ItemList items={upcoming} names={names} onOpen={open} showDate empty="다가오는 일정이 없습니다." />
      </section>

      {edit && (
        <Modal title={edit.id ? (edit.kind === 'trip' ? '여행 수정' : '일정 수정') : '새 일정'} onClose={() => setEdit(null)}>
          <Field label="종류">
            <div className="chips">
              {(Object.keys(KIND_LABEL) as DraftKind[]).map((k) => (
                <button type="button" key={k} className={`chip ${edit.kind === k ? 'on' : ''}`} onClick={() => {
                  if (k === 'trip' && !edit.end_date) {
                    const next = new Date(edit.start_date + 'T00:00:00'); next.setDate(next.getDate() + 1)
                    return setEdit({ ...edit, kind: k, end_date: ymd(next) })
                  }
                  setEdit({ ...edit, kind: k })
                }}>
                  {KIND_LABEL[k].icon} {KIND_LABEL[k].label}
                </button>
              ))}
            </div>
          </Field>
          <Field label="제목"><input value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })}
            placeholder={edit.kind === 'trip' ? '2027 제주 가족여행' : '할머니 칠순 잔치, 아이 예방접종…'} /></Field>
          <label className="check">
            <input type="checkbox" checked={!edit.end_date || edit.end_date <= edit.start_date}
              onChange={(e) => {
                if (e.target.checked) return setEdit({ ...edit, end_date: null })
                const next = new Date(edit.start_date + 'T00:00:00'); next.setDate(next.getDate() + 1)
                setEdit({ ...edit, end_date: ymd(next) })
              }} />
            {edit.kind === 'trip' ? '당일치기' : '당일 일정'}
          </label>
          <div className="row">
            <Field label={edit.kind === 'trip' ? '출발' : (!edit.end_date || edit.end_date <= edit.start_date ? '날짜' : '시작일')}>
              <input type="date" value={edit.start_date} onChange={(e) => setEdit({
                ...edit, start_date: e.target.value,
                // 시작일을 종료일 뒤로 옮기면 종료일도 같이 맞춤
                end_date: edit.end_date && e.target.value > edit.end_date ? e.target.value : edit.end_date,
              })} />
            </Field>
            {edit.end_date && edit.end_date > edit.start_date && (
              <Field label={edit.kind === 'trip' ? '돌아오는 날' : '종료일'}>
                <input type="date" min={edit.start_date} value={edit.end_date} onChange={(e) => setEdit({ ...edit, end_date: e.target.value || null })} />
              </Field>
            )}
          </div>
          <div className="row">
            {edit.kind !== 'trip' && <Field label="시간"><input type="time" value={edit.time ?? ''} onChange={(e) => setEdit({ ...edit, time: e.target.value || null })} /></Field>}
            <Field label={edit.kind === 'trip' ? '목적지' : '장소'}><input value={edit.location ?? ''} onChange={(e) => setEdit({ ...edit, location: e.target.value || null })} /></Field>
          </div>
          <Field label={edit.kind === 'trip' ? '함께 가는 사람' : '참석하는 사람'}>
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
          {edit.kind === 'trip' && (
            <p className="hint">저장하면 여행 목록에도 들어가고, 세부 계획(일정·숙소·교통·준비물·경비)은 여행 상세에서 채울 수 있어요. 달력에는 여행만 표시되고, 세부 계획은 여행 상세에서 볼 수 있어요.</p>
          )}
          <div className="actions">
            {edit.id && <button className="danger" onClick={() => remove(edit)}>삭제</button>}
            {edit.kind === 'trip' && <button className="secondary" disabled={!edit.title || !edit.start_date} onClick={() => save(true)}>저장하고 세부 계획 →</button>}
            <button disabled={!edit.title || !edit.start_date} onClick={() => save()}>저장</button>
          </div>
        </Modal>
      )}
    </div>
  )
}

export function ItemList({ items, names, onOpen, showDate, empty }: {
  items: CalItem[]; names: Map<string, string>; onOpen?: (it: CalItem) => void; showDate?: boolean; empty: string
}) {
  if (!items.length) return <p className="hint">{empty}</p>
  return (
    <ul className="list">
      {items.map((it) => {
        const e = it.event
        const t = !it.sub ? it.trip : undefined
        const place = e?.location ?? t?.destination
        const who = e?.person_ids ?? t?.person_ids ?? []
        const body = (
          <span>
            {showDate && <span className="hint">{fmt(it.date)} </span>}
            {it.icon} <strong>{it.title}</strong>
            {it.time && <span className="hint"> · {it.time}</span>}
            {it.sub && it.trip && <span className="hint"> · ✈️ {it.trip.title}</span>}
            {t && <span className="hint"> · {fmt(t.start_date)}~{fmt(t.end_date)}</span>}
            {place && <span className="hint"> · 📍{place}</span>}
            {!!who.length && <span className="hint"> · {who.map((id) => names.get(id)).filter(Boolean).join(', ')}</span>}
            {e?.notes && <span className="hint block">{e.notes}</span>}
          </span>
        )
        const clickable = onOpen && (e || it.trip || it.link)
        return (
          <li key={it.key} onClick={() => clickable && onOpen?.(it)}>
            {!onOpen && it.link ? <Link to={it.link}>{body}</Link> : !onOpen && t ? <Link to={`/trips/${t.id}`}>{body}</Link> : body}
          </li>
        )
      })}
    </ul>
  )
}
