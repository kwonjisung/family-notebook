import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { useApp } from '../lib/app'
import { Field } from '../components/ui'

const INVITE_KEY = 'family-notebook:invite'

/** 초대 링크(?invite=CODE)로 들어오면 로그인 후에도 코드를 기억해 둡니다 */
export function rememberInviteFromUrl() {
  const code = new URLSearchParams(window.location.search).get('invite')
  if (code) localStorage.setItem(INVITE_KEY, code.toUpperCase())
}

export default function FamilySetup({ onDone }: { onDone?: () => void }) {
  const { session, reload, selectFamily } = useApp()
  const savedCode = localStorage.getItem(INVITE_KEY) ?? ''
  const [mode, setMode] = useState<'choose' | 'create' | 'join'>(savedCode ? 'join' : 'choose')
  const [myName, setMyName] = useState(session?.user.user_metadata?.name ?? '')
  const [name, setName] = useState('')
  const [code, setCode] = useState(savedCode)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  /** 버튼을 눌렀을 때 진행 상태와 오류를 항상 화면에 보여줍니다 */
  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setErr('')
    try { await fn() } catch (e) { setErr(`오류: ${(e as Error).message}`) } finally { setBusy(false) }
  }

  const done = async (id: string) => {
    const check = await supabase.from('families').select('id').eq('id', id).maybeSingle()
    if (check.error || !check.data) throw new Error(`가족은 만들어졌지만 불러오지 못했습니다: ${check.error?.message ?? '권한 설정을 확인해주세요'}`)
    localStorage.removeItem(INVITE_KEY)
    selectFamily(id); await reload(); onDone?.()
  }

  const explain = (msg: string) =>
    msg.includes('Could not find the function') || msg.includes('does not exist')
      ? `DB 설정이 아직 안 된 것 같습니다. Supabase SQL Editor에서 schema.sql을 실행했는지 확인해주세요. (${msg})`
      : msg.includes('JWT') || msg.includes('not signed in') ? `로그인이 만료됐습니다. 로그아웃 후 다시 로그인해주세요. (${msg})` : msg

  const create = () => run(async () => {
    const { data, error } = await supabase.rpc('create_family', { family_name: name.trim(), my_name: myName.trim() })
    if (error) throw new Error(explain(error.message))
    await done(data as string)
  })
  const join = () => run(async () => {
    const { data, error } = await supabase.rpc('join_family', { code, my_name: myName.trim() })
    if (error) throw new Error(error.message.includes('invalid') ? '초대 코드가 맞지 않습니다' : explain(error.message))
    await done(data as string)
  })

  if (mode === 'choose') {
    return (
      <div className="center">
        <div className="card">
          <h2>가족수첩 시작하기</h2>
          <button className="choice" onClick={() => setMode('create')}>
            <strong>🏡 처음이에요</strong><span>우리 가족 수첩을 새로 만들고 가족을 초대합니다</span>
          </button>
          <button className="choice secondary" onClick={() => setMode('join')}>
            <strong>✉️ 초대받았어요</strong><span>가족에게 받은 초대 코드로 참여합니다</span>
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="center">
      <div className="card">
        <button className="ghost" onClick={() => { setMode('choose'); setErr('') }}>← 뒤로</button>
        <h2>{mode === 'create' ? '새 가족 만들기' : '초대 코드로 참여'}</h2>
        <Field label="가족 안에서 내 이름"><input value={myName} onChange={(e) => setMyName(e.target.value)} placeholder="예: 아빠" /></Field>
        {mode === 'create' ? (
          <>
            <Field label="가족 이름"><input value={name} onChange={(e) => setName(e.target.value)} placeholder="예: 권씨네" /></Field>
            <button disabled={busy} onClick={() => (!name.trim() || !myName.trim() ? setErr('내 이름과 가족 이름을 모두 입력해주세요') : create())}>{busy ? '만드는 중…' : '만들기'}</button>
            <p className="hint">만든 뒤 설정 탭에서 초대 링크를 가족에게 보낼 수 있어요.</p>
          </>
        ) : (
          <>
            <Field label="초대 코드"><input value={code} onChange={(e) => setCode(e.target.value)} placeholder="8자리 코드" /></Field>
            <button disabled={busy} onClick={() => (!code.trim() || !myName.trim() ? setErr('내 이름과 초대 코드를 모두 입력해주세요') : join())}>{busy ? '참여하는 중…' : '참여하기'}</button>
          </>
        )}
        {err && <p className="error">{err}</p>}
        <hr />
        <p className="hint">{session?.user.email} 로 로그인됨 · <button className="ghost" onClick={() => supabase.auth.signOut()}>로그아웃</button></p>
      </div>
    </div>
  )
}
