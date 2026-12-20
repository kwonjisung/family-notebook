import { Link } from 'react-router-dom'
import { useApp } from '../lib/app'

/** 우리집: 가족 관련 정보·관리 기능 모음. 새 가정 공유 기능은 여기에 칸을 추가합니다. */
const SECTIONS: { title: string; items: { to: string; icon: string; label: string; desc: string }[] }[] = [
  {
    title: '가족',
    items: [
      { to: '/people', icon: '👨‍👩‍👧', label: '가족 구성원', desc: '생일, 연락처, 건강 메모, 기념일' },
      { to: '/dday', icon: '⏳', label: 'D-day', desc: '다가오는 날 D-N, 지난 날 D+N' },
    ],
  },
  {
    title: '빠른 저장',
    items: [
      { to: '/ssok', icon: '📸', label: '쏙', desc: '문서·사진 바로 찍어 기록에 넣기 (고화질)' },
    ],
  },
  {
    title: '살림·관리',
    items: [
      { to: '/todo', icon: '✅', label: '할일', desc: '집안 할일 체크, 담당·마감·반복, 장바구니 앱 연동' },
      { to: '/ledger', icon: '💰', label: '가계부', desc: '월별 수입·지출, 항목별 정리, 월 정산' },
      { to: '/car', icon: '🚗', label: '차량 주행거리', desc: '연간 상한 관리, 하루 운행 가능 거리' },
    ],
  },
  {
    title: '모아보기',
    items: [
      { to: '/places', icon: '📍', label: '갈만한 곳', desc: '가 보고 싶은 곳 모아 두기, 이름만 넣으면 주소·정보 자동' },
      { to: '/trips', icon: '✈️', label: '여행 목록', desc: '지난 여행과 세부 일정' },
    ],
  },
  {
    title: '앱',
    items: [
      { to: '/settings', icon: '⚙️', label: '설정', desc: '디자인(테마 6가지), 가족 초대, 계정' },
    ],
  },
]

export default function House() {
  const { family } = useApp()
  return (
    <div>
      <div className="page-header"><h1>🏡 {family?.name ?? '우리집'}</h1></div>
      {SECTIONS.map((s) => (
        <section key={s.title}>
          <h3 className="home-title">{s.title}</h3>
          <div className="card hub">
            {s.items.map((it) => (
              <Link key={it.to} to={it.to} className="hub-item">
                <span className="hub-icon">{it.icon}</span>
                <span className="hub-text"><b>{it.label}</b><small className="hint">{it.desc}</small></span>
                <span className="hint">›</span>
              </Link>
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}
