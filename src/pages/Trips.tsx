import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useFamily, useRows } from '../lib/app'
import { fmt } from '../lib/dates'
import type { AlbumLink, Trip, TripItem, TripItemKind } from '../lib/types'
import { Empty, Field, Modal, PageHeader, clean } from '../components/ui'
import RecordTabs from '../components/RecordTabs'

const blankTrip = { title: '', destination: '', start_date: '', end_date: '', notes: '', album_link_id: null as string | null }

export function TripList() {
  const family = useFamily()
  const nav = useNavigate()
  const { rows } = useRows<Trip>('trips', { order: 'start_date' })
  const [edit, setEdit] = useState<typeof blankTrip | null>(null)

  const create = async () => {
    if (!edit) return
    const { data, error } = await supabase.from('trips').insert(clean({ ...edit, family_id: family.id })).select().single()
    if (error) return alert(error.message)
    nav(`/trips/${data.id}`)
  }

  return (
    <div>
      <RecordTabs />
      <PageHeader title="여행" action={<button onClick={() => setEdit({ ...blankTrip })}>+ 새 여행</button>} />
      {!rows.length && <Empty>계획 중인 여행이나 다녀온 여행을 추가해보세요.</Empty>}
      <div className="cards">
        {rows.map((t) => (
          <Link key={t.id} to={`/trips/${t.id}`} className="card trip">
            <h3>✈️ {t.title}</h3>
            <p className="hint">{t.destination} {t.start_date && `· ${fmt(t.start_date)} ~ ${fmt(t.end_date)}`}</p>
          </Link>
        ))}
      </div>
      {edit && (
        <Modal title="새 여행" onClose={() => setEdit(null)}>
          <TripFields value={edit} onChange={setEdit} />
          <div className="actions"><button disabled={!edit.title} onClick={create}>만들기</button></div>
        </Modal>
      )}
    </div>
  )
}

function TripFields({ value, onChange }: { value: typeof blankTrip; onChange: (v: typeof blankTrip) => void }) {
  const links = useRows<AlbumLink>('album_links').rows
  return (
    <>
      <Field label="여행 이름"><input value={value.title} onChange={(e) => onChange({ ...value, title: e.target.value })} placeholder="2027 제주 가족여행" /></Field>
      <Field label="목적지"><input value={value.destination ?? ''} onChange={(e) => onChange({ ...value, destination: e.target.value })} /></Field>
      <div className="row">
        <Field label="출발"><input type="date" value={value.start_date ?? ''} onChange={(e) => onChange({ ...value, start_date: e.target.value })} /></Field>
        <Field label="도착"><input type="date" value={value.end_date ?? ''} onChange={(e) => onChange({ ...value, end_date: e.target.value })} /></Field>
      </div>
      <Field label="메모"><textarea value={value.notes ?? ''} onChange={(e) => onChange({ ...value, notes: e.target.value })} /></Field>
      <Field label="구글포토 공유앨범">
        <select value={value.album_link_id ?? ''} onChange={(e) => onChange({ ...value, album_link_id: e.target.value || null })}>
          <option value="">없음</option>{links.map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}
        </select>
      </Field>
    </>
  )
}

const KINDS: { kind: TripItemKind; label: string }[] = [
  { kind: 'schedule', label: '일정' }, { kind: 'stay', label: '숙소' }, { kind: 'transport', label: '교통' },
  { kind: 'checklist', label: '준비물' }, { kind: 'expense', label: '경비' },
]

export function TripDetail() {
  const { id } = useParams()
  const family = useFamily()
  const nav = useNavigate()
  const trips = useRows<Trip>('trips')
  const items = useRows<TripItem>('trip_items', { order: 'day', ascending: true, eq: ['trip_id', id!] })
  const links = useRows<AlbumLink>('album_links').rows
  const [tab, setTab] = useState<TripItemKind>('schedule')
  const [edit, setEdit] = useState<Partial<TripItem> | null>(null)
  const [editTrip, setEditTrip] = useState<typeof blankTrip | null>(null)
  const trip = trips.rows.find((t) => t.id === id)
  if (!trip) return <p className="hint">불러오는 중…</p>

  const list = items.rows.filter((i) => i.kind === tab)
  const total = items.rows.filter((i) => i.kind === 'expense').reduce((s, i) => s + Number(i.amount ?? 0), 0)
  const album = links.find((l) => l.id === trip.album_link_id)

  const saveItem = async () => {
    if (!edit) return
    const row = clean({ kind: tab, day: edit.day ?? '', time: edit.time ?? '', title: edit.title ?? '', detail: edit.detail ?? '',
      amount: edit.amount ?? null, done: edit.done ?? false, trip_id: trip.id, family_id: family.id })
    const { error } = edit.id ? await supabase.from('trip_items').update(row).eq('id', edit.id) : await supabase.from('trip_items').insert(row)
    if (error) return alert(error.message)
    setEdit(null); items.reload()
  }
  const toggle = async (i: TripItem) => { await supabase.from('trip_items').update({ done: !i.done }).eq('id', i.id); items.reload() }
  const saveTrip = async () => {
    await supabase.from('trips').update(clean({ ...editTrip! })).eq('id', trip.id); setEditTrip(null); trips.reload()
  }

  return (
    <div>
      <Link to="/calendar">← 일정</Link> · <Link to="/trips">여행 목록</Link>
      <PageHeader title={trip.title} action={<button className="secondary" onClick={() => setEditTrip({ ...blankTrip, ...trip } as typeof blankTrip)}>수정</button>} />
      <p className="hint">{trip.destination} · {fmt(trip.start_date)} ~ {fmt(trip.end_date)}</p>
      {trip.notes && <p className="body">{trip.notes}</p>}
      {album && <p><a href={album.url} target="_blank" rel="noreferrer">📷 구글포토 앨범 열기: {album.title}</a></p>}
      <p><Link to={`/photobooks?trip=${trip.id}`}>📖 이 여행으로 포토북 만들기</Link></p>

      <div className="tabs">
        {KINDS.map((k) => <button key={k.kind} className={tab === k.kind ? 'on' : ''} onClick={() => setTab(k.kind)}>{k.label}</button>)}
      </div>
      <ul className="list card">
        {list.map((i) => (
          <li key={i.id}>
            {tab === 'checklist'
              ? <label className="check"><input type="checkbox" checked={i.done} onChange={() => toggle(i)} /> <span className={i.done ? 'done' : ''}>{i.title}</span></label>
              : <span onClick={() => setEdit(i)}>{i.day && <span className="hint">{fmt(i.day)} {i.time} </span>}<strong>{i.title}</strong>{i.detail && <span className="hint"> · {i.detail}</span>}</span>}
            {tab === 'expense' && <span>{Number(i.amount ?? 0).toLocaleString()}원</span>}
            {tab === 'checklist' && <button className="ghost" onClick={() => setEdit(i)}>✎</button>}
          </li>
        ))}
        {!list.length && <li className="hint">항목이 없습니다.</li>}
        {tab === 'expense' && <li><strong>합계</strong><strong>{total.toLocaleString()}원</strong></li>}
      </ul>
      <button onClick={() => setEdit({})}>+ {KINDS.find((k) => k.kind === tab)!.label} 추가</button>
      <hr />
      <button className="danger" onClick={async () => { if (confirm('여행을 삭제할까요?')) { await supabase.from('trips').delete().eq('id', trip.id); nav('/trips') } }}>여행 삭제</button>

      {edit && (
        <Modal title={KINDS.find((k) => k.kind === tab)!.label} onClose={() => setEdit(null)}>
          <Field label="이름"><input value={edit.title ?? ''} onChange={(e) => setEdit({ ...edit, title: e.target.value })} /></Field>
          {tab !== 'checklist' && (
            <div className="row">
              <Field label="날짜"><input type="date" value={edit.day ?? ''} onChange={(e) => setEdit({ ...edit, day: e.target.value })} /></Field>
              <Field label="시간"><input type="time" value={edit.time ?? ''} onChange={(e) => setEdit({ ...edit, time: e.target.value })} /></Field>
            </div>
          )}
          <Field label={tab === 'stay' || tab === 'transport' ? '예약번호·주소·메모' : '메모'}><textarea value={edit.detail ?? ''} onChange={(e) => setEdit({ ...edit, detail: e.target.value })} /></Field>
          {tab === 'expense' && <Field label="금액 (원)"><input type="number" value={edit.amount ?? ''} onChange={(e) => setEdit({ ...edit, amount: e.target.value ? Number(e.target.value) : null })} /></Field>}
          <div className="actions">
            {edit.id && <button className="danger" onClick={async () => { await supabase.from('trip_items').delete().eq('id', edit.id!); setEdit(null); items.reload() }}>삭제</button>}
            <button disabled={!edit.title} onClick={saveItem}>저장</button>
          </div>
        </Modal>
      )}
      {editTrip && (
        <Modal title="여행 수정" onClose={() => setEditTrip(null)}>
          <TripFields value={editTrip} onChange={setEditTrip} />
          <div className="actions"><button onClick={saveTrip}>저장</button></div>
        </Modal>
      )}
    </div>
  )
}
