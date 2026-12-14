import { useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useFamily, useRows } from '../lib/app'
import { fmt, today } from '../lib/dates'
import type { Entry, Person } from '../lib/types'
import { Empty, Field, Modal, PageHeader } from '../components/ui'
import { PhotoField, PhotoStrip } from '../components/Photos'

type Draft = { id?: string; date: string; title: string; body: string; tags: string; person_ids: string[]; photo_ids: string[] }

export default function Journal() {
  const family = useFamily()
  const { rows, reload } = useRows<Entry>('entries', { order: 'date' })
  const people = useRows<Person>('people').rows
  const [edit, setEdit] = useState<Draft | null>(null)
  const [q, setQ] = useState('')
  const [tag, setTag] = useState('')

  const names = useMemo(() => new Map(people.map((p) => [p.id, p.name])), [people])
  const allTags = useMemo(() => [...new Set(rows.flatMap((r) => r.tags))], [rows])
  const filtered = rows.filter((r) => (!tag || r.tags.includes(tag)) &&
    (!q || `${r.title} ${r.body ?? ''}`.toLowerCase().includes(q.toLowerCase())))

  const byMonth = new Map<string, Entry[]>()
  for (const e of filtered) {
    const m = e.date.slice(0, 7)
    byMonth.set(m, [...(byMonth.get(m) ?? []), e])
  }

  const save = async () => {
    if (!edit) return
    const row = {
      family_id: family.id, date: edit.date, title: edit.title, body: edit.body || null,
      tags: edit.tags.split(/[,#\s]+/).map((t) => t.trim()).filter(Boolean),
      person_ids: edit.person_ids, photo_ids: edit.photo_ids,
    }
    const { error } = edit.id ? await supabase.from('entries').update(row).eq('id', edit.id) : await supabase.from('entries').insert(row)
    if (error) return alert(error.message)
    setEdit(null); reload()
  }

  return (
    <div>
      <PageHeader title="기록" action={<button onClick={() => setEdit({ date: today(), title: '', body: '', tags: '', person_ids: [], photo_ids: [] })}>+ 새 기록</button>} />
      <div className="row filters">
        <input placeholder="검색" value={q} onChange={(e) => setQ(e.target.value)} />
        <select value={tag} onChange={(e) => setTag(e.target.value)}>
          <option value="">모든 태그</option>{allTags.map((t) => <option key={t}>{t}</option>)}
        </select>
      </div>
      {!rows.length && <Empty>아이 첫걸음, 가족 모임, 병원 다녀온 일… 무엇이든 기록해보세요.</Empty>}
      {[...byMonth].map(([month, list]) => (
        <section key={month}>
          <h3 className="month">{month.replace('-', '년 ')}월</h3>
          {list.map((e) => (
            <article key={e.id} className="card entry" onClick={() => setEdit({ ...e, body: e.body ?? '', tags: e.tags.join(', ') })}>
              <div className="hint">{fmt(e.date)}</div>
              <h3>{e.title}</h3>
              {e.body && <p className="body">{e.body}</p>}
              <PhotoStrip ids={e.photo_ids} />
              <div className="chips">
                {e.person_ids.map((id) => names.get(id) && <span key={id} className="chip">{names.get(id)}</span>)}
                {e.tags.map((t) => <span key={t} className="chip tag">#{t}</span>)}
              </div>
            </article>
          ))}
        </section>
      ))}

      {edit && (
        <Modal title={edit.id ? '기록 수정' : '새 기록'} onClose={() => setEdit(null)}>
          <Field label="날짜"><input type="date" value={edit.date} onChange={(e) => setEdit({ ...edit, date: e.target.value })} /></Field>
          <Field label="제목"><input value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} /></Field>
          <Field label="내용"><textarea rows={6} value={edit.body} onChange={(e) => setEdit({ ...edit, body: e.target.value })} /></Field>
          <Field label="태그 (쉼표로 구분)"><input value={edit.tags} onChange={(e) => setEdit({ ...edit, tags: e.target.value })} placeholder="성장, 병원, 모임" /></Field>
          <Field label="함께한 사람">
            <div className="chips">
              {people.map((p) => (
                <button type="button" key={p.id} className={`chip ${edit.person_ids.includes(p.id) ? 'on' : ''}`}
                  onClick={() => setEdit({ ...edit, person_ids: edit.person_ids.includes(p.id) ? edit.person_ids.filter((x) => x !== p.id) : [...edit.person_ids, p.id] })}>
                  {p.name}
                </button>
              ))}
            </div>
          </Field>
          <Field label="사진"><PhotoField value={edit.photo_ids} onChange={(ids) => setEdit({ ...edit, photo_ids: ids })} /></Field>
          <div className="actions">
            {edit.id && <button className="danger" onClick={async () => { if (confirm('삭제할까요?')) { await supabase.from('entries').delete().eq('id', edit.id!); setEdit(null); reload() } }}>삭제</button>}
            <button disabled={!edit.title} onClick={save}>저장</button>
          </div>
        </Modal>
      )}
    </div>
  )
}
