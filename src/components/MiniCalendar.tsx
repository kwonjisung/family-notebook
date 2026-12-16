import { useState } from 'react'
import type { CalItem } from '../pages/Calendar'

const pad = (n: number) => String(n).padStart(2, '0')
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

/** 홈용 간단 달력: 날짜와 일정 점만. 날짜를 누르면 onSelect */
export default function MiniCalendar({ itemsBetween, selected, onSelect, bare }: {
  itemsBetween: (from: string, to: string) => CalItem[]
  selected: string | null
  onSelect: (day: string | null) => void
  bare?: boolean
}) {
  const [month, setMonth] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1) })
  const start = new Date(month); start.setDate(1 - month.getDay())
  const weeks = Math.ceil((month.getDay() + new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate()) / 7)
  const days = Array.from({ length: weeks * 7 }, (_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return d })
  const items = itemsBetween(ymd(days[0]), ymd(days[days.length - 1]))
  const count = new Map<string, { n: number; trip: boolean }>()
  for (const it of items) {
    const c = count.get(it.date) ?? { n: 0, trip: false }
    count.set(it.date, { n: c.n + 1, trip: c.trip || (!!it.trip && !it.sub) })
  }
  const todayKey = ymd(new Date())
  const shift = (n: number) => { setMonth(new Date(month.getFullYear(), month.getMonth() + n, 1)); onSelect(null) }

  return (
    <div className={bare ? 'mini-cal' : 'mini-cal card'}>
      <div className="mini-head">
        <button className="ghost" onClick={() => shift(-1)}>‹</button>
        <strong>{month.getFullYear()}.{pad(month.getMonth() + 1)}</strong>
        <button className="ghost" onClick={() => shift(1)}>›</button>
      </div>
      <div className="mini-grid">
        {['일', '월', '화', '수', '목', '금', '토'].map((w) => <span key={w} className="mini-w">{w}</span>)}
        {days.map((d) => {
          const key = ymd(d)
          const c = count.get(key)
          return (
            <button key={key} type="button" onClick={() => onSelect(selected === key ? null : key)}
              className={`mini-d ${d.getMonth() !== month.getMonth() ? 'out' : ''} ${key === todayKey ? 'today' : ''} ${key === selected ? 'sel' : ''} ${d.getDay() === 0 ? 'sun' : ''} ${c?.trip ? 'trip' : ''}`}>
              <span>{d.getDate()}</span>
              <i className="dots">{c ? '•'.repeat(Math.min(c.n, 3)) : ''}</i>
            </button>
          )
        })}
      </div>
    </div>
  )
}
