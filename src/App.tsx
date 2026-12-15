import { useEffect } from 'react'
import { BrowserRouter, NavLink, Route, Routes } from 'react-router-dom'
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
import VersionFooter from './components/VersionFooter'

const NAV = [
  { to: '/', label: '홈', icon: '🏠' },
  { to: '/calendar', label: '일정', icon: '📅' },
  { to: '/people', label: '가족', icon: '👨‍👩‍👧' },
  { to: '/journal', label: '기록', icon: '📝' },
  { to: '/photobooks', label: '포토북', icon: '📖' },
  { to: '/photos', label: '사진', icon: '📷' },
  { to: '/settings', label: '설정', icon: '⚙️' },
]

function Shell() {
  const { session, loading, family } = useApp()
  useEffect(() => { if (session && googleClientId) loadGis().catch(() => {}) }, [session])

  if (!configured) return <div className="center card">.env 파일에 Supabase 설정을 넣어주세요. README를 참고하세요.</div>
  if (loading) return <div className="center hint">불러오는 중…</div>
  if (!session) return <Login />
  if (!family) return <FamilySetup />

  return (
    <div className="shell">
      <nav className="nav no-print">
        <div className="brand">📒 가족수첩</div>
        {NAV.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.to === '/'}><span>{n.icon}</span><small>{n.label}</small></NavLink>
        ))}
      </nav>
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
        </Routes>
        <VersionFooter />
      </main>
    </div>
  )
}

export default function App() {
  return <BrowserRouter><AppProvider><Shell /></AppProvider></BrowserRouter>
}
