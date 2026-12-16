import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useFamily, useRows } from '../lib/app'
import { fmt, today } from '../lib/dates'
import type { Entry, Trip } from '../lib/types'
import { PhotoStrip } from '../components/Photos'
import { ItemList, useCalendarItems } from './Calendar'
import MiniCalendar from '../components/MiniCalendar'
import { CarSummary } from './Car'

export default function Home() {
  const family = useFamily()
  const { itemsBetween, people } = useCalendarItems()
  const entries = useRows<Entry>('entries', { order: 'date' }).rows.slice(0, 5)
  const trips = useRows<Trip>('trips', { order: 'start_date' }).rows
  const [day, setDay] = useState<string | null>(null)
  const names = useMemo(() => new Map(people.map((p) => [p.id, p.name])), [people])

  const t = today()
  const to = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10)
  // 여러 날짜에 걸친 일정은 첫날만 표시
  const upcoming = itemsBetween(t, to).filter((i, idx, arr) => arr.findIndex((x) => x.title === i.title && x.icon === i.icon) === idx)
  const days = (d: string) => Math.round((new Date(d + 'T00:00:00').getTime() - new Date(t + 'T00:00:00').getTime()) / 86400000)

  const nextTrip = trips.filter((x) => x.end_date && x.end_date >= t)
    .sort((a, b) => (a.start_date ?? '').localeCompare(b.start_date ?? ''))[0]

  return (
    <div>
      <div className="home-title hint">{family.name}</div>
      <MiniCalendar itemsBetween={itemsBetween} selected={day} onSelect={setDay} />
      {day ? (
        <section className="card home-list">
          <div className="page-header"><strong>{fmt(day)}</strong><Link to="/calendar">달력에서 추가 →</Link></div>
          <ItemList items={itemsBetween(day, day)} names={names} empty="이 날은 일정이 없습니다." />
        </section>
      ) : (
        <section className="card home-list">
          {upcoming.length ? (
            <ul className="list">
              {upcoming.slice(0, 10).map((u) => (
                <li key={u.key}>
                  <Link to={u.trip && !u.sub ? `/trips/${u.trip.id}` : u.link ?? '/calendar'} className="row-link">
                    <span className="hint">{fmt(u.date).slice(5)}</span> {u.icon} {u.title}{u.time && <span className="hint"> · {u.time}</span>}
                  </Link>
                  <span className="badge">{days(u.date) === 0 ? '오늘' : `D-${days(u.date)}`}</span>
                </li>
              ))}
            </ul>
          ) : <p className="hint">다가오는 일정이 없습니다. <Link to="/calendar">일정 추가 →</Link></p>}
        </section>
      )}

      <CarSummary />

      {nextTrip && (
        <section className="card">
          <h2>다음 여행</h2>
          <Link to={`/trips/${nextTrip.id}`} className="row-link">
            <strong>{nextTrip.title}</strong> <span className="hint">{nextTrip.destination} · {fmt(nextTrip.start_date)} ~ {fmt(nextTrip.end_date)}</span>
          </Link>
        </section>
      )}

      <section className="card">
        <h2>최근 기록</h2>
        {entries.length ? entries.map((e) => (
          <div key={e.id} className="entry-mini">
            <div><span className="hint">{fmt(e.date)}</span> <strong>{e.title}</strong></div>
            <PhotoStrip ids={e.photo_ids.slice(0, 4)} />
          </div>
        )) : <p className="hint">아직 기록이 없습니다.</p>}
        <Link to="/journal">기록 전체 보기 →</Link>
      </section>
    </div>
  )
}
