import { NavLink } from 'react-router-dom'

/** 우리집 › 할일 안의 하위 메뉴: 할일 / 반복 관리 */
export default function TodoTabs() {
  return (
    <div className="seg no-print">
      <NavLink to="/todo">할일</NavLink>
      <NavLink to="/routine">반복 관리</NavLink>
    </div>
  )
}
