import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useFamily, useRows } from '../lib/app'
import { fmt, today } from '../lib/dates'
import type { Entry, Trip } from '../lib/types'
import { PhotoStrip } from '../components/Photos'
import { ItemList, useCalendarItems } from './Calendar'

export default function Home() {
  const family = useFamily()
  const { itemsBetween, people } = useCalendarItems()
  const entries = useRows<Entry>('entries', { order: 'date' }).rows.slice(0, 5)
  const trips = useRows<Trip>('trips', { order: 'start_date' }).rows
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
      <h1>{family.name}</h1>
      <section className="card">
        <div className="page-header"><h2>다가오는 30일</h2><Link to="/calendar">달력 →</Link></div>
        {upcoming.length ? (
          <ul className="list">
            {upcoming.slice(0, 8).map((u) => (
              <li key={u.key}>
                <span>{u.icon} {u.title}{u.event?.time && <span className="hint"> · {u.event.time}</span>}</span>
                <span className="badge">{days(u.date) === 0 ? '오늘' : `D-${days(u.date)}`}</span>
              </li>
            ))}
          </ul>
        ) : <p className="hint">30일 안에 일정이 없습니다. <Link to="/calendar">일정</Link>에서 가족 행사를 추가해보세요.</p>}
      </section>

      <section className="card">
        <h2>오늘</h2>
        <ItemList items={itemsBetween(t, t)} names={names} empty="오늘은 일정이 없습니다." />
      </section>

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
