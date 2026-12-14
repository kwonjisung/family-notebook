import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { useApp, useFamily } from '../lib/app'
import { PageHeader } from '../components/ui'
import FamilySetup from './FamilySetup'

export default function Settings() {
  const { families, selectFamily, members, session } = useApp()
  const family = useFamily()
  const [adding, setAdding] = useState(false)
  if (adding) return <FamilySetup onDone={() => setAdding(false)} />

  const share = async () => {
    const text = `가족수첩 "${family.name}"에 초대합니다. 아래 링크로 들어와 Google 로그인하면 바로 참여할 수 있어요. (초대 코드: ${family.invite_code})\n${window.location.origin}/?invite=${family.invite_code}`
    if (navigator.share) await navigator.share({ text }).catch(() => {})
    else { await navigator.clipboard.writeText(text); alert('초대 문구를 복사했습니다') }
  }

  return (
    <div>
      <PageHeader title="설정" />
      <section className="card">
        <h2>{family.name}</h2>
        <p>초대 코드: <strong className="code">{family.invite_code}</strong></p>
        <button onClick={share}>가족 초대하기</button>
        <h3>참여 중인 가족</h3>
        <ul className="list">
          {members.map((m) => <li key={m.user_id}><span>{m.display_name ?? '이름 없음'}{m.user_id === session?.user.id && ' (나)'}</span><span className="hint">{m.role === 'owner' ? '관리자' : '멤버'}</span></li>)}
        </ul>
      </section>
      <section className="card">
        <h3>가족 그룹 전환</h3>
        <select value={family.id} onChange={(e) => selectFamily(e.target.value)}>
          {families.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
        </select>
        <button className="secondary" onClick={() => setAdding(true)}>다른 가족 만들기/참여</button>
      </section>
      <section className="card">
        <p className="hint">{session?.user.email}</p>
        <button className="secondary" onClick={() => supabase.auth.signOut()}>로그아웃</button>
      </section>
    </div>
  )
}
