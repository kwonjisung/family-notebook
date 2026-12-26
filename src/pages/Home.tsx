import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useFamily, useRows } from '../lib/app'
import { fmt, today } from '../lib/dates'
import { useBestUrls, useThumbUrls } from '../lib/thumbs'
import type { Entry, PhotoRef } from '../lib/types'
import { man, monthEnd } from '../lib/ledger'
import { ItemList, useCalendarItems } from './Calendar'
import MiniCalendar from '../components/MiniCalendar'
import { useCarInfo } from './Car'
import { dueBadge, type Todo } from './Todos'
import { routineStatus, useRoutines } from '../lib/routines'
import { RoutineBar, RoutineUndo } from '../components/RoutineParts'
import { ddayLabel, diffDays, type Dday } from './Ddays'

const WEEK = '일월화수목금토'
const dayDiff = (d: string, t: string) => Math.round((new Date(d + 'T00:00:00').getTime() - new Date(t + 'T00:00:00').getTime()) / 86400000)
const dLabel = (n: number) => (n === 0 ? '오늘' : n > 0 ? `D-${n}` : `D+${-n}`)

/** 홈: 위젯 화면 */
export default function Home() {
  const family = useFamily()
  const { itemsBetween, people } = useCalendarItems()
  const [day, setDay] = useState<string | null>(null)
  const [addOpen, setAddOpen] = useState(false)
  const names = useMemo(() => new Map(people.map((p) => [p.id, p.name])), [people])
  const t = today()
  const now = new Date()
  const to = new Date(Date.now() + 60 * 86400000).toISOString().slice(0, 10)
  const upcoming = itemsBetween(t, to).filter((i, idx, arr) => arr.findIndex((x) => x.title === i.title && x.icon === i.icon) === idx)
  const ddays = useRows<Dday>('ddays').rows
  // 홈 고정 D-day: 다가오는 날(가까운 순) → 지난 날(최근 순)
  const pinnedAll = ddays.filter((d) => d.pinned).sort((a, b) => {
    const da = diffDays(a.date), db = diffDays(b.date)
    if ((da >= 0) !== (db >= 0)) return da >= 0 ? -1 : 1
    return da >= 0 ? da - db : db - da
  })
  const pinned = pinnedAll.length === 1 ? pinnedAll[0] : null
  const dday = upcoming.find((u) => u.icon === '🎂' || u.icon === '💝') ?? upcoming.find((u) => u.trip && !u.sub)

  return (
    <div className="home">
      <header className="home-head">
        <div>
          <span className="home-family">{family.name} 가족수첩</span>
          <span className="home-date">{now.getMonth() + 1}월 {now.getDate()}일 {WEEK[now.getDay()]}요일</span>
        </div>
        <div className="quick">
          <button className="w-round" aria-label="빠른 추가" onClick={() => setAddOpen(!addOpen)}>+</button>
          {addOpen && (
            <div className="quick-menu" onClick={() => setAddOpen(false)}>
              <Link to="/ssok">📸 쏙 (바로 찍기)</Link>
              <Link to="/todo">할일 추가</Link>
              <Link to="/calendar">일정 추가</Link>
              <Link to="/dday?new=1">D-day 추가</Link>
              <Link to="/journal">기록 쓰기</Link>
              <Link to="/ledger">가계부 쓰기</Link>
              <Link to="/car">주행 km 기록</Link>
            </div>
          )}
        </div>
      </header>

      <div className="widgets">
        <section className="widget w-wide w-cal">
          <MiniCalendar itemsBetween={itemsBetween} selected={day} onSelect={setDay} bare />
          <div className="w-upcoming">
            <div className="w-label">{day ? `${Number(day.slice(5, 7))}월 ${Number(day.slice(8))}일` : '다가오는 일정'}</div>
            {day ? (
              <ItemList items={itemsBetween(day, day)} names={names} empty="일정이 없어요." />
            ) : upcoming.length ? upcoming.slice(0, 4).map((u) => (
              <Link key={u.key} to={u.trip && !u.sub ? `/trips/${u.trip.id}` : u.link ?? '/calendar'} className="w-ev">
                <span className={dayDiff(u.date, t) <= 3 ? 'w-when hot' : 'w-when'}>{WEEK[new Date(u.date + 'T00:00:00').getDay()]} {Number(u.date.slice(8))} · {dLabel(dayDiff(u.date, t))}</span>
                <span className="w-ev-title">{u.title}</span>
              </Link>
            )) : <Link to="/calendar" className="hint">다가오는 일정이 없어요. 추가하기 ›</Link>}
          </div>
        </section>

        <CarWidget />
        <LedgerWidget />
        <PhotoWidget />

        {pinnedAll.length > 1 ? (
          <Link to="/dday" className="widget w-wide w-ddays">
            <span className="w-label">D-day</span>
            <div className="w-dd-grid">
              {pinnedAll.slice(0, 8).map((d) => (
                <div key={d.id} className={`w-dd ${diffDays(d.date) === 0 ? 'today' : diffDays(d.date) < 0 ? 'past' : ''}`}>
                  <span className="w-dd-title">{d.icon ?? '📌'} {d.title}</span>
                  <b className="w-dd-num">{ddayLabel(d)}</b>
                  <span className="w-dd-date">{fmt(d.date)}</span>
                </div>
              ))}
            </div>
          </Link>
        ) : pinned ? (
          <Link to="/dday" className="widget w-dday">
            <span className="w-label">D-day</span>
            <div><b className="w-big accent">{ddayLabel(pinned)}</b><span className="w-title">{pinned.icon} {pinned.title}</span></div>
            <span className="w-sub">{fmt(pinned.date)}</span>
          </Link>
        ) : (
          <Link to={dday?.link ?? (dday?.trip ? `/trips/${dday.trip.id}` : '/dday')} className="widget w-dday">
            <span className="w-label">D-day</span>
            {dday ? (
              <>
                <div><b className="w-big accent">{dLabel(dayDiff(dday.date, t))}</b><span className="w-title">{dday.title}</span></div>
                <span className="w-sub">{fmt(dday.date).slice(5)} ({WEEK[new Date(dday.date + 'T00:00:00').getDay()]})</span>
              </>
            ) : <span className="w-sub">우리집 › D-day에서 날짜를 넣으면 여기에 떠요</span>}
          </Link>
        )}

        <RoutineWidget />
        <TodoWidget />
        <RecentEntry />
      </div>
    </div>
  )
}

function Ring({ pct }: { pct: number }) {
  const r = 29, c = 2 * Math.PI * r
  return (
    <div className="ring">
      <svg width="70" height="70" viewBox="0 0 70 70" aria-hidden="true">
        <circle cx="35" cy="35" r={r} fill="none" stroke="var(--track)" strokeWidth="8" />
        <circle cx="35" cy="35" r={r} fill="none" stroke="var(--accent-dark)" strokeWidth="8" strokeLinecap="round" strokeDasharray={`${(Math.min(100, pct) / 100) * c} ${c}`} transform="rotate(-90 35 35)" />
      </svg>
      <span>{Math.round(pct)}%</span>
    </div>
  )
}

function CarWidget() {
  const info = useCarInfo()
  const first = info?.[0]
  return (
    <Link to="/car" className="widget">
      <span className="w-label">차량 주행</span>
      {first ? (
        <>
          <Ring pct={(first.a.used / first.a.cumLimit) * 100} />
          <span className="w-sub">{first.a.closed ? `${first.a.p.index + 1}년차 마감` : <><b>하루 {Math.max(0, first.a.daily).toFixed(0)}km</b>까지 여유</>}</span>
        </>
      ) : <span className="w-sub">{info ? '차를 등록해 보세요' : '불러오는 중…'}</span>}
    </Link>
  )
}

function LedgerWidget() {
  const family = useFamily()
  const m = today().slice(0, 7)
  const [v, setV] = useState<{ exp: number; budget: number } | null>(null)
  useEffect(() => {
    (async () => {
      const [e, o] = await Promise.all([
        supabase.from('ledger_entries').select('amount,kind').eq('family_id', family.id).gte('date', `${m}-01`).lte('date', monthEnd(m)),
        supabase.from('ledger_options').select('budget').eq('family_id', family.id).eq('kind', 'expense'),
      ])
      const exp = (e.data ?? []).filter((x) => x.kind === 'expense').reduce((s, x) => s + Number(x.amount), 0)
      const budget = (o.data ?? []).reduce((s, x) => s + (x.budget ?? 0), 0)
      setV({ exp, budget })
    })()
  }, [family.id, m])
  const pct = v && v.budget ? (v.exp / v.budget) * 100 : 0
  return (
    <Link to="/ledger" className="widget">
      <span className="w-label">{Number(m.slice(5))}월 가계부</span>
      <div><span className="w-sub">지출</span><b className="w-big">{v ? `${man(v.exp)}${v.exp >= 10000 ? '' : '원'}` : '–'}</b></div>
      {v && v.budget > 0 ? (
        <div className="w-bar-wrap">
          <div className="w-bar"><i style={{ width: `${Math.min(100, pct)}%` }} className={pct > 100 ? 'over' : ''} /></div>
          <span className="w-sub">예산 {man(v.budget)} 중 {Math.round(pct)}%</span>
        </div>
      ) : <span className="w-sub">예산을 정하면 막대가 보여요</span>}
    </Link>
  )
}

function PhotoWidget() {
  const photos = useRows<PhotoRef>('photo_refs', { order: 'taken_at' }).rows
  const t = today()
  const lastYear = `${Number(t.slice(0, 4)) - 1}${t.slice(4)}`
  const memory = photos.find((p) => p.taken_at && Math.abs(dayDiff(p.taken_at.slice(0, 10), lastYear)) <= 3)
  const pick = memory ?? photos[0]
  const big = useBestUrls(pick ? [pick] : [])
  const small = useThumbUrls(pick ? [pick] : [])
  const url = pick ? big[pick.id] ?? (pick.thumb_path ? small[pick.thumb_path] : undefined) : undefined
  return (
    <Link to="/photos" className="widget w-photo">
      {url ? <img src={url} alt="" /> : null}
      <div className="w-photo-text">
        <span>{memory ? '1년 전 이맘때' : pick ? '최근 사진' : '사진'}</span>
        <b>{pick?.taken_at ? fmt(pick.taken_at) : pick ? '사진 보기' : '사진을 올려 보세요'}</b>
      </div>
    </Link>
  )
}

function RecentEntry() {
  const entries = useRows<Entry>('entries', { order: 'date' }).rows
  const e = entries[0]
  const firstLine = e?.body?.split('\n').map((x) => x.replace(/^[•·\-\s]+/, '')).filter(Boolean).slice(0, 2).join(' · ')
  return (
    <Link to="/journal" className="widget w-wide w-recent">
      <span className="w-doc" aria-hidden="true">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M6 3h9l4 4v14H6z" /><path d="M9 12h7M9 16h5" /></svg>
      </span>
      <div className="w-recent-text">
        <span className="w-label">최근 기록{e ? ` · ${fmt(e.date).slice(5)}` : ''}</span>
        <b className="w-title">{e?.title ?? '아직 기록이 없어요'}</b>
        {firstLine && <span className="w-sub ellipsis">{firstLine}</span>}
      </div>
    </Link>
  )
}

/** 반복 관리: 급한 순서로 4개, 여기서 바로 "했어요" */
function RoutineWidget() {
  const { rows, markDone, undo, undoDone } = useRoutines()
  if (!rows.length) return null
  const over = rows.filter((r) => routineStatus(r).left < 0).length
  return (
    <section className="widget w-wide w-routine">
      <Link to="/routine" className="w-label">🔁 반복 관리 {over ? <b>{over}개 지남</b> : null}</Link>
      {rows.slice(0, 4).map((r) => {
        const s = routineStatus(r)
        return (
          <div key={r.id} className="w-rt-row">
            <Link to="/routine" className="w-rt-main">
              <span className="rt-head"><span className="w-todo-t">{r.icon} {r.title}</span><small className={`w-rt-when ${s.cls}`}>{s.label}</small></span>
              <RoutineBar r={r} />
            </Link>
            <button className="rt-done" aria-label={`${r.title} 했어요`} onClick={() => markDone(r)}>했어요</button>
          </div>
        )
      })}
      <RoutineUndo undo={undo} onUndo={undoDone} />
    </section>
  )
}

function TodoWidget() {
  const { rows } = useRows<Todo>('todos', { order: 'created_at', ascending: false })
  const open = rows.filter((r) => !r.done).sort((a, b) => (a.due_date ?? '9999').localeCompare(b.due_date ?? '9999'))
  if (!rows.length) return null
  return (
    <Link to="/todo" className="widget w-wide w-todo">
      <div className="w-label">✅ 할일 {open.length ? <b>{open.length}</b> : null}</div>
      {!open.length && <div className="hint">남은 할 일이 없어요 🎉</div>}
      {open.slice(0, 4).map((t) => {
        const b = dueBadge(t.due_date)
        return <div key={t.id} className="w-todo-row"><span className="w-todo-box" /><span className="w-todo-t">{t.title}</span>{t.assignee && <small className="hint">{t.assignee}</small>}{b.label && <span className={`todo-due ${b.cls}`}>{b.label}</span>}</div>
      })}
    </Link>
  )
}
