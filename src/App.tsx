import { useEffect, useState } from 'react'
import { BrowserRouter, Link, Route, Routes, useLocation } from 'react-router-dom'
import { AppProvider, useApp } from './lib/app'
import { configured } from './lib/supabase'
import { googleClientId, loadGis } from './lib/googlePhotos'
import Login from './pages/Login'
import FamilySetup from './pages/FamilySetup'
import Home from './pages/Home'
import People from './pages/People'
import Journal from './pages/Journal'
import { TripDetail, TripList } from './pages/Trips'
import { PhotobookList, PhotobookView } from './pages/Photobooks'
import PhotoLibrary from './pages/PhotoLibrary'
import Settings from './pages/Settings'
import CalendarPage from './pages/Calendar'
import House from './pages/House'
import CarPage from './pages/Car'
import LedgerPage from './pages/Ledger'
import Ssok from './pages/Ssok'
import Todos from './pages/Todos'
import Routines from './pages/Routines'
import Ddays from './pages/Ddays'
import Places from './pages/Places'
import RealEstate from './pages/RealEstate'
import Accounts from './pages/Accounts'
import VersionFooter from './components/VersionFooter'
import WhatsNew from './components/WhatsNew'
import RecordMenu from './components/RecordMenu'
import { syncThemeFromAccount } from './lib/theme'

/** 메인 메뉴(휴대폰 아래 탭, PC 왼쪽 메뉴)는 이 6개로 고정. 새 가정 기능은 '우리집'(pages/House.tsx)에 추가 */
const NAV = [
  { to: '/', label: '홈', icon: '🏠', match: ['/'] },
  { to: '/calendar', label: '일정', icon: '📅', match: ['/calendar'] },
  { to: '/journal', label: '기록', icon: '📝', match: ['/journal', '/places', '/trips'] },
  { to: '/photos', label: '사진', icon: '📷', match: ['/photos', '/photobooks'] },
  { to: '/house', label: '우리집', icon: '🏡', match: ['/house', '/people', '/car', '/ledger', '/todo', '/routine', '/dday', '/realestate', '/accounts'] },
  { to: '/settings', label: '설정', icon: '⚙️', match: ['/settings'] },
]

function Nav() {
  const { pathname } = useLocation()
  const [menu, setMenu] = useState<DOMRect | null>(null)
  useEffect(() => setMenu(null), [pathname])
  const on = (m: string[]) => m.some((p) => (p === '/' ? pathname === '/' : pathname === p || pathname.startsWith(p + '/')))
  return (
    <nav className="nav no-print">
      <div className="brand">📒 가족수첩</div>
      {NAV.map((n) => {
        const active = on(n.match)
        // 기록 탭: 이미 기록·갈만한 곳·여행 화면이면 한 번 더 눌렀을 때 하위 메뉴를 펼침
        const isRec = n.to === '/journal'
        return (
          <Link key={n.to} to={n.to} className={`${active ? 'active' : ''} ${isRec ? 'rec-nav' : ''}`}
            aria-haspopup={isRec ? 'menu' : undefined}
            onClick={isRec && active ? (e) => { e.preventDefault(); setMenu(menu ? null : e.currentTarget.getBoundingClientRect()) } : undefined}>
            <span>{n.icon}</span><small>{n.label}{isRec && active && <i className="rec-caret" aria-hidden="true">▴</i>}</small>
          </Link>
        )
      })}
      {menu && <RecordMenu anchor={menu} onClose={() => setMenu(null)} />}
      <VersionFooter place="nav" />
    </nav>
  )
}

function Shell() {
  const { session, loading, family } = useApp()
  const { pathname } = useLocation()
  useEffect(() => { if (session && googleClientId) loadGis().catch(() => {}) }, [session])
  useEffect(() => { if (session) syncThemeFromAccount().catch(() => {}) }, [session])

  if (!configured) return <div className="center card">.env 파일에 Supabase 설정을 넣어주세요. README를 참고하세요.</div>
  if (loading) return <div className="center hint">불러오는 중…</div>
  if (!session) return <Login />
  if (!family) return <FamilySetup />
  // 쏙은 아래 탭 없이 따로 열림
  if (pathname === '/ssok') return <main className="ssok-main"><Ssok /></main>

  return (
    <div className="shell">
      <Nav />
      <main>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/calendar" element={<CalendarPage />} />
          <Route path="/people" element={<People />} />
          <Route path="/journal" element={<Journal />} />
          <Route path="/trips" element={<TripList />} />
          <Route path="/trips/:id" element={<TripDetail />} />
          <Route path="/photobooks" element={<PhotobookList />} />
          <Route path="/photobooks/:id" element={<PhotobookView />} />
          <Route path="/photos" element={<PhotoLibrary />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/house" element={<House />} />
          <Route path="/car" element={<CarPage />} />
          <Route path="/ledger" element={<LedgerPage />} />
          <Route path="/todo" element={<Todos />} />
          <Route path="/routine" element={<Routines />} />
          <Route path="/dday" element={<Ddays />} />
          <Route path="/places" element={<Places />} />
          <Route path="/realestate" element={<RealEstate />} />
          <Route path="/accounts" element={<Accounts />} />
        </Routes>
        <VersionFooter />
      </main>
      <WhatsNew />
    </div>
  )
}

export default function App() {
  return <BrowserRouter><AppProvider><Shell /></AppProvider></BrowserRouter>
}
