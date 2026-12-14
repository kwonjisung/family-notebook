import { Link } from 'react-router-dom'
import { useFamily, useRows } from '../lib/app'
import { fmt, nextOccurrence } from '../lib/dates'
import type { Anniversary, Entry, Person, Trip } from '../lib/types'
import { PhotoStrip } from '../components/Photos'

export default function Home() {
  const family = useFamily()
  const people = useRows<Person>('people').rows
  const annivs = useRows<Anniversary>('anniversaries').rows
  const entries = useRows<Entry>('entries', { order: 'date' }).rows.slice(0, 5)
  const trips = useRows<Trip>('trips', { order: 'start_date' }).rows

  const upcoming = [
    ...people.filter((p) => p.birthday).map((p) => ({
      key: 'p' + p.id, title: `${p.name} 생일${p.birthday_lunar ? ' (음력)' : ''}`, ...nextOccurrence(p.birthday!),
    })),
    ...annivs.map((a) => ({ key: 'a' + a.id, title: a.title, ...nextOccurrence(a.date, a.yearly) })),
  ].filter((u) => u.days >= 0 && u.days <= 60).sort((a, b) => a.days - b.days)

  const nextTrip = trips.filter((t) => t.end_date && t.end_date >= new Date().toISOString().slice(0, 10))
    .sort((a, b) => (a.start_date ?? '').localeCompare(b.start_date ?? ''))[0]

  return (
    <div>
      <h1>{family.name}</h1>
      <section className="card">
        <h2>다가오는 날 (60일)</h2>
        {upcoming.length ? (
          <ul className="list">
            {upcoming.map((u) => (
              <li key={u.key}><span>{u.title}</span><span className="badge">{u.days === 0 ? '오늘' : `D-${u.days}`}</span></li>
            ))}
          </ul>
        ) : <p className="hint">60일 안에 생일이나 기념일이 없습니다. <Link to="/people">구성원</Link>에서 생일을 입력해보세요.</p>}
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
