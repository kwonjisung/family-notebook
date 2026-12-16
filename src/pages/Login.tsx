import { supabase } from '../lib/supabase'

export default function Login() {
  const signIn = () => supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: window.location.origin + (window.location.pathname.startsWith('/ssok') ? '/ssok' : '') },
  })
  return (
    <div className="center">
      <div className="card hero">
        <div className="logo">📒</div>
        <h1>가족수첩</h1>
        <p>우리 가족의 정보, 기록, 여행, 사진을 한곳에.</p>
        {localStorage.getItem('family-notebook:invite') && <p className="badge">✉️ 가족 초대를 받으셨어요. 로그인하면 바로 참여할 수 있어요.</p>}
        <button onClick={signIn}>Google 계정으로 시작하기</button>
      </div>
    </div>
  )
}
