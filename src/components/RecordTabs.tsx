import { NavLink } from 'react-router-dom'
import { RecordIcon, RECORD_MENU } from './RecordIcons'
import { useRecordCounts } from '../lib/recordCounts'

/** 기록 탭 맨 위, 화면 폭을 채우는 아이콘 탭줄: 기록 / 갈만한 곳 / 여행 + 숫자 배지 */
export default function RecordTabs() {
  const c = useRecordCounts()
  const badge = { journal: c.entries, places: c.want, trips: c.trip } as Record<string, number | string | null>
  return (
    <nav className="rec-tabs no-print" aria-label="기록 메뉴">
      {RECORD_MENU.map((m) => (
        <NavLink key={m.key} to={m.to} end={m.end}>
          <RecordIcon name={m.key} size={24} />
          <span className="rec-label">{m.label}{badge[m.key] != null && badge[m.key] !== 0 && <b className="rec-badge">{badge[m.key]}</b>}</span>
        </NavLink>
      ))}
    </nav>
  )
}
