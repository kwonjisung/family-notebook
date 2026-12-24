import { Link } from 'react-router-dom'
import { useApp } from '../lib/app'

/** 우리집: 가족 정보와 매일 관리하는 도구 모음. 모아 두고 돌아보는 것(기록·갈만한 곳·여행)은 기록 탭에 둡니다. */
const SECTIONS: { title: string; items: { to: string; icon: string; label: string; desc: string }[] }[] = [
  {
    title: '가족',
    items: [
      { to: '/people', icon: '👨‍👩‍👧', label: '가족 구성원', desc: '생일, 연락처, 건강 메모, 기념일' },
      { to: '/dday', icon: '⏳', label: 'D-day', desc: '다가오는 날 D-N, 지난 날 D+N' },
    ],
  },
  {
    title: '살림·관리',
    items: [
      { to: '/todo', icon: '✅', label: '할일', desc: '집안 할일 체크, 담당·마감·반복, 장바구니 앱 연동' },
      { to: '/ledger', icon: '💰', label: '가계부', desc: '월별 수입·지출, 항목별 정리, 월 정산' },
      { to: '/accounts', icon: '🏦', label: '계좌정보', desc: '은행·계좌번호·예금주 적어 두고 바로 복사' },
      { to: '/realestate', icon: '🏢', label: '부동산', desc: '보유 부동산·시세·대출, 전세·월세 계약과 만기' },
      { to: '/car', icon: '🚗', label: '차량 주행거리', desc: '연간 상한 관리, 하루 운행 가능 거리' },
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
