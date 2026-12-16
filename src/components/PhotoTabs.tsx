import { NavLink } from 'react-router-dom'

/** 사진 탭 안의 하위 메뉴: 사진 / 포토북 */
export default function PhotoTabs() {
  return (
    <div className="seg no-print">
      <NavLink to="/photos">사진</NavLink>
      <NavLink to="/photobooks" end>포토북</NavLink>
    </div>
  )
}
