import { NavLink } from 'react-router-dom'

/** 기록 탭 안의 하위 메뉴: 기록 / 갈만한 곳 / 여행 (사진 탭의 PhotoTabs와 같은 모양) */
export default function RecordTabs() {
  return (
    <div className="seg no-print">
      <NavLink to="/journal">기록</NavLink>
      <NavLink to="/places">갈만한 곳</NavLink>
      <NavLink to="/trips" end>여행</NavLink>
    </div>
  )
}
