import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { useApp } from '../lib/app'
import { Field } from '../components/ui'

export default function FamilySetup({ onDone }: { onDone?: () => void }) {
  const { session, reload, selectFamily } = useApp()
  const [myName, setMyName] = useState(session?.user.user_metadata?.name ?? '')
  const [name, setName] = useState('')
  const [code, setCode] = useState('')
  const [err, setErr] = useState('')

  const done = async (id: string) => { selectFamily(id); await reload(); onDone?.() }

  const create = async () => {
    const { data, error } = await supabase.rpc('create_family', { family_name: name, my_name: myName })
    if (error) return setErr(error.message)
    done(data as string)
  }
  const join = async () => {
    const { data, error } = await supabase.rpc('join_family', { code, my_name: myName })
    if (error) return setErr(error.message.includes('invalid') ? '초대 코드가 맞지 않습니다' : error.message)
    done(data as string)
  }

  return (
    <div className="center">
      <div className="card">
        <h2>가족 그룹</h2>
        <Field label="가족 안에서 내 이름"><input value={myName} onChange={(e) => setMyName(e.target.value)} placeholder="예: 아빠" /></Field>
        <hr />
        <h3>새 가족 만들기</h3>
        <Field label="가족 이름"><input value={name} onChange={(e) => setName(e.target.value)} placeholder="예: 권씨네" /></Field>
        <button disabled={!name} onClick={create}>만들기</button>
        <hr />
        <h3>초대 코드로 참여</h3>
        <Field label="초대 코드"><input value={code} onChange={(e) => setCode(e.target.value)} placeholder="8자리 코드" /></Field>
        <button className="secondary" disabled={!code} onClick={join}>참여하기</button>
        {err && <p className="error">{err}</p>}
      </div>
    </div>
  )
}
