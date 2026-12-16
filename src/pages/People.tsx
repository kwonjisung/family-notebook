import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { useFamily, useRows } from '../lib/app'
import { age, fmt } from '../lib/dates'
import { annivTitle, type Anniversary, type Person } from '../lib/types'
import { Empty, Field, Modal, PageHeader, clean } from '../components/ui'
import { PhotoField, PhotoStrip } from '../components/Photos'

const blank = { name: '', relation: '', birthday: '', birthday_lunar: false, blood_type: '', phone: '', health_notes: '', notes: '', photo_id: null as string | null }

export default function People() {
  const family = useFamily()
  const { rows, reload } = useRows<Person>('people', { order: 'birthday', ascending: true })
  const annivs = useRows<Anniversary>('anniversaries', { order: 'date', ascending: true })
  const [edit, setEdit] = useState<(typeof blank & { id?: string }) | null>(null)
  const [anniv, setAnniv] = useState<{ id?: string; title: string; date: string; yearly: boolean; show_years: boolean } | null>(null)

  const save = async () => {
    if (!edit) return
    const { id, ...rest } = edit
    const row = clean({ ...rest, family_id: family.id })
    const { error } = id ? await supabase.from('people').update(row).eq('id', id) : await supabase.from('people').insert(row)
    if (error) return alert(error.message)
    setEdit(null); reload()
  }
  const remove = async (id: string) => {
    if (!confirm('삭제할까요?')) return
    await supabase.from('people').delete().eq('id', id); setEdit(null); reload()
  }
  const saveAnniv = async () => {
    if (!anniv) return
    const { id, ...rest } = anniv
    const row = { ...rest, family_id: family.id }
    if (id) await supabase.from('anniversaries').update(row).eq('id', id)
    else await supabase.from('anniversaries').insert(row)
    setAnniv(null); annivs.reload()
  }

  return (
    <div>
      <PageHeader title="가족 구성원" action={<button onClick={() => setEdit({ ...blank })}>+ 추가</button>} />
      {!rows.length && <Empty>구성원을 추가해보세요.</Empty>}
      <div className="cards">
        {rows.map((p) => (
          <div key={p.id} className="card person" onClick={() => setEdit({ ...blank, ...p } as typeof blank & { id: string })}>
            {p.photo_id && <PhotoStrip ids={[p.photo_id]} />}
            <div>
              <h3>{p.name} <span className="hint">{p.relation}</span></h3>
              {p.birthday && <p>🎂 {fmt(p.birthday)}{p.birthday_lunar && ' (음력)'} · 만 {age(p.birthday)}세</p>}
              {p.blood_type && <p>🩸 {p.blood_type}형</p>}
              {p.phone && <p>📞 <a href={`tel:${p.phone}`} onClick={(e) => e.stopPropagation()}>{p.phone}</a></p>}
              {p.health_notes && <p>💊 {p.health_notes}</p>}
            </div>
          </div>
        ))}
      </div>

      <PageHeader title="기념일" action={<button className="secondary" onClick={() => setAnniv({ title: '', date: '', yearly: true, show_years: false })}>+ 기념일</button>} />
      <ul className="list card">
        {annivs.rows.map((a) => (
          <li key={a.id} onClick={() => setAnniv({ id: a.id, title: a.title, date: a.date, yearly: a.yearly, show_years: !!a.show_years })}><span>{a.title}</span><span className="hint">{fmt(a.date)}{a.yearly ? ' · 매년' : ''}{a.yearly && a.show_years ? ` · 올해 ${new Date().getFullYear() - Number(a.date.slice(0, 4))}주년` : ''}</span></li>
        ))}
        {!annivs.rows.length && <li className="hint">결혼기념일, 제사, 이사한 날 등을 기록해두세요.</li>}
      </ul>

      {edit && (
        <Modal title={edit.id ? '구성원 수정' : '구성원 추가'} onClose={() => setEdit(null)}>
          <Field label="이름"><input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
          <Field label="관계"><input value={edit.relation ?? ''} onChange={(e) => setEdit({ ...edit, relation: e.target.value })} placeholder="아빠, 엄마, 첫째, 할머니…" /></Field>
          <div className="row">
            <Field label="생일"><input type="date" value={edit.birthday ?? ''} onChange={(e) => setEdit({ ...edit, birthday: e.target.value })} /></Field>
            <label className="check"><input type="checkbox" checked={edit.birthday_lunar} onChange={(e) => setEdit({ ...edit, birthday_lunar: e.target.checked })} /> 음력</label>
          </div>
          <div className="row">
            <Field label="혈액형"><select value={edit.blood_type ?? ''} onChange={(e) => setEdit({ ...edit, blood_type: e.target.value })}>
              <option value="">-</option>{['A', 'B', 'O', 'AB'].map((b) => <option key={b}>{b}</option>)}
            </select></Field>
            <Field label="연락처"><input type="tel" value={edit.phone ?? ''} onChange={(e) => setEdit({ ...edit, phone: e.target.value })} /></Field>
          </div>
          <Field label="건강 메모 (알레르기, 복용약, 다니는 병원)"><textarea value={edit.health_notes ?? ''} onChange={(e) => setEdit({ ...edit, health_notes: e.target.value })} /></Field>
          <Field label="기타 메모 (치수, 좋아하는 것 등)"><textarea value={edit.notes ?? ''} onChange={(e) => setEdit({ ...edit, notes: e.target.value })} /></Field>
          <Field label="프로필 사진"><PhotoField value={edit.photo_id ? [edit.photo_id] : []} onChange={(ids) => setEdit({ ...edit, photo_id: ids[ids.length - 1] ?? null })} /></Field>
          <div className="actions">
            {edit.id && <button className="danger" onClick={() => remove(edit.id!)}>삭제</button>}
            <button disabled={!edit.name} onClick={save}>저장</button>
          </div>
        </Modal>
      )}

      {anniv && (
        <Modal title="기념일" onClose={() => setAnniv(null)}>
          <Field label="이름"><input value={anniv.title} onChange={(e) => setAnniv({ ...anniv, title: e.target.value })} /></Field>
          <Field label="날짜"><input type="date" value={anniv.date} onChange={(e) => setAnniv({ ...anniv, date: e.target.value })} /></Field>
          <label className="check"><input type="checkbox" checked={anniv.yearly} onChange={(e) => setAnniv({ ...anniv, yearly: e.target.checked })} /> 매년 반복</label>
          {anniv.yearly && <label className="check"><input type="checkbox" checked={anniv.show_years} onChange={(e) => setAnniv({ ...anniv, show_years: e.target.checked })} /> 달력에 "N주년"으로 표시{anniv.date && anniv.show_years ? <small className="hint"> (예: {annivTitle({ ...anniv, id: '', family_id: '' }, `${new Date().getFullYear() + (`${new Date().getFullYear()}${anniv.date.slice(4)}` < new Date().toISOString().slice(0, 10) ? 1 : 0)}${anniv.date.slice(4)}`)})</small> : null}</label>}
          <div className="actions">
            {anniv.id && <button className="danger" onClick={async () => { await supabase.from('anniversaries').delete().eq('id', anniv.id!); setAnniv(null); annivs.reload() }}>삭제</button>}
            <button disabled={!anniv.title || !anniv.date} onClick={saveAnniv}>저장</button>
          </div>
        </Modal>
      )}
    </div>
  )
}
