/**
 * 우리집 › 계좌정보 (/accounts): 은행·계좌번호·예금주를 적어 두고 눌러서 복사.
 * 가족 모두에게 보입니다. 비밀번호·보안카드 번호를 적는 칸은 일부러 두지 않습니다.
 */
import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useApp, useFamily, useRows } from '../lib/app'
import type { Person } from '../lib/types'
import { Empty, Field, Modal, PageHeader, clean } from '../components/ui'

type Account = {
  id: string; family_id: string; bank: string; number: string; holder: string | null
  nickname: string | null; kind: string; memo: string | null
}
type Draft = { id?: string; bank: string; number: string; holder: string; nickname: string; kind: string; memo: string }

const KINDS = ['입출금', '예금', '적금', '청약', '증권', '대출', '기타']
const BANKS = ['국민은행', '신한은행', '우리은행', '하나은행', '농협은행', '기업은행', '카카오뱅크', '토스뱅크', '케이뱅크', 'SC제일은행', '새마을금고', '신협', '우체국', '수협은행', 'iM뱅크', '부산은행', '경남은행', '광주은행', '전북은행', '제주은행', '산업은행', '씨티은행']
const NO_HOLDER = '예금주 안 적음'

export default function Accounts() {
  const family = useFamily()
  const { members } = useApp()
  const { rows, loading, reload } = useRows<Account>('bank_accounts', { ascending: true })
  const people = useRows<Person>('people').rows
  const [viewId, setViewId] = useState<string | null>(null)
  const [edit, setEdit] = useState<Draft | null>(null)
  const [saving, setSaving] = useState(false)
  const [toast, setToast] = useState('')
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(''), 2500); return () => clearTimeout(t) }, [toast])

  const holders = [...new Set(rows.map((r) => r.holder ?? NO_HOLDER))]
  const names = [...new Set([...people.map((p) => p.name), ...members.map((m) => m.display_name), ...rows.map((r) => r.holder)].filter(Boolean) as string[])]
  const view = rows.find((r) => r.id === viewId)
  const set = (k: keyof Draft, v: string) => setEdit((d) => (d ? { ...d, [k]: v } : d))

  const copy = async (text: string, done: string) => {
    try { await navigator.clipboard.writeText(text); setToast(done) }
    catch { setToast('복사하지 못했어요. 번호를 길게 눌러 복사해 주세요') }
  }
  const copyNumber = (a: Account) => copy(a.number, '📋 계좌번호를 복사했어요')

  const save = async () => {
    if (!edit || !edit.bank.trim() || !edit.number.trim() || saving) return
    setSaving(true)
    const row = {
      family_id: family.id, bank: edit.bank.trim(), number: edit.number.trim(), kind: edit.kind,
      ...clean({ holder: edit.holder.trim(), nickname: edit.nickname.trim(), memo: edit.memo.trim() }),
    }
    const { error } = edit.id
      ? await supabase.from('bank_accounts').update(row).eq('id', edit.id)
      : await supabase.from('bank_accounts').insert(row)
    setSaving(false)
    if (error) return alert(error.message)
    setEdit(null); reload()
  }
  const remove = async () => {
    if (!edit?.id || !confirm('이 계좌를 지울까요?')) return
    const { error } = await supabase.from('bank_accounts').delete().eq('id', edit.id)
    if (error) return alert(error.message)
    setEdit(null); setViewId(null); reload()
  }

  return (
    <div>
      <PageHeader title="🏦 계좌정보" action={<button onClick={() => setEdit({ bank: '', number: '', holder: '', nickname: '', kind: '입출금', memo: '' })}>+ 계좌</button>} />
      <p className="hint">가족 모두에게 보여요. 비밀번호나 보안카드 번호는 적지 마세요.</p>

      {!loading && !rows.length && <Empty>자주 쓰는 계좌를 적어 두세요. 계좌번호를 바로 복사할 수 있어요.</Empty>}
      {holders.map((h) => (
        <section key={h}>
          <h3 className="home-title">{h}</h3>
          <div className="card hub">
            {rows.filter((r) => (r.holder ?? NO_HOLDER) === h).map((a) => (
              <div key={a.id} className="acct-row">
                <button className="acct-main" onClick={() => setViewId(a.id)}>
                  <span><b>{a.nickname || a.bank}</b> <small className="hint">{[a.nickname && a.bank, a.kind].filter(Boolean).join(' · ')}</small></span>
                  <span className="acct-no">{a.number}</span>
                </button>
                <button className="ghost" onClick={() => copyNumber(a)} aria-label={`${a.nickname || a.bank} 계좌번호 복사`}>복사</button>
              </div>
            ))}
          </div>
        </section>
      ))}

      {view && !edit && (
        <Modal title={view.nickname || view.bank} onClose={() => setViewId(null)}>
          <dl className="re-dl">
            <dt>은행</dt><dd>{view.bank}</dd>
            <dt>계좌번호</dt><dd className="acct-no">{view.number}</dd>
            {view.holder && <><dt>예금주</dt><dd>{view.holder}</dd></>}
            <dt>종류</dt><dd>{view.kind}</dd>
            {view.memo && <><dt>메모</dt><dd>{view.memo}</dd></>}
          </dl>
          <div className="actions">
            <button className="ghost" onClick={() => setEdit({ id: view.id, bank: view.bank, number: view.number, holder: view.holder ?? '', nickname: view.nickname ?? '', kind: view.kind, memo: view.memo ?? '' })}>편집</button>
            <button className="ghost" onClick={() => copy([view.bank, view.number, view.holder].filter(Boolean).join(' '), '📋 은행·번호·예금주를 복사했어요')}>전체 복사</button>
            <button onClick={() => copyNumber(view)}>번호 복사</button>
          </div>
        </Modal>
      )}

      {edit && (
        <Modal title={edit.id ? '계좌 수정' : '새 계좌'} onClose={() => setEdit(null)}>
          <Field label="은행"><input value={edit.bank} list="acct-banks" autoFocus placeholder="예: 국민은행" onChange={(e) => set('bank', e.target.value)} /></Field>
          <datalist id="acct-banks">{BANKS.map((b) => <option key={b} value={b} />)}</datalist>
          <Field label="계좌번호"><input value={edit.number} autoComplete="off" placeholder="예: 123-456-789012" onChange={(e) => set('number', e.target.value)} /></Field>
          <Field label="예금주"><input value={edit.holder} list="acct-names" autoComplete="off" onChange={(e) => set('holder', e.target.value)} /></Field>
          <datalist id="acct-names">{names.map((n) => <option key={n} value={n} />)}</datalist>
          <Field label="별명·쓰임"><input value={edit.nickname} placeholder="예: 생활비 통장, 관리비 보내는 곳" onChange={(e) => set('nickname', e.target.value)} /></Field>
          <div className="field"><span>종류</span><div className="chips">{KINDS.map((k) => <button type="button" key={k} className={`chip ${edit.kind === k ? 'on' : ''}`} onClick={() => set('kind', k)}>{k}</button>)}</div></div>
          <Field label="메모"><textarea rows={3} value={edit.memo} placeholder="자동이체 날짜, 만기, 지점 등" onChange={(e) => set('memo', e.target.value)} /></Field>
          <p className="hint">비밀번호나 보안카드 번호는 적지 마세요.</p>
          <div className="actions">
            {edit.id && <button className="danger" onClick={remove}>삭제</button>}
            <button disabled={saving || !edit.bank.trim() || !edit.number.trim()} onClick={save}>저장</button>
          </div>
        </Modal>
      )}
      {toast && <div className="todo-toast acct-toast">{toast}</div>}
    </div>
  )
}
