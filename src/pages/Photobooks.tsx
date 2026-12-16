import PhotoTabs from '../components/PhotoTabs'
import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useFamily, useRows } from '../lib/app'
import { fmt } from '../lib/dates'
import type { AlbumLink, Photobook, PhotobookPage, Trip } from '../lib/types'
import { Empty, Field, Modal, PageHeader, clean } from '../components/ui'
import { PhotoChooser, usePhotos } from '../components/Photos'
import { useBestUrls, useThumbUrls } from '../lib/thumbs'

export function PhotobookList() {
  const family = useFamily()
  const nav = useNavigate()
  const [params] = useSearchParams()
  const { rows } = useRows<Photobook>('photobooks')
  const trips = useRows<Trip>('trips').rows
  const [edit, setEdit] = useState<{ title: string; description: string; trip_id: string } | null>(null)

  useEffect(() => {
    const tripId = params.get('trip')
    const t = trips.find((x) => x.id === tripId)
    if (t) setEdit({ title: `${t.title} 포토북`, description: '', trip_id: t.id })
  }, [params, trips])

  const create = async () => {
    const { data, error } = await supabase.from('photobooks').insert(clean({ ...edit!, family_id: family.id })).select().single()
    if (error) return alert(error.message)
    nav(`/photobooks/${data.id}`)
  }

  return (
    <div>
      <PhotoTabs />
      <PageHeader title="포토북" action={<button onClick={() => setEdit({ title: '', description: '', trip_id: '' })}>+ 새 포토북</button>} />
      {!rows.length && <Empty>여행, 아이 성장, 명절… 주제별로 사진을 모아 포토북을 만들어보세요. 원본은 구글포토에 그대로 있습니다.</Empty>}
      <div className="cards">
        {rows.map((b) => <BookCard key={b.id} book={b} />)}
      </div>
      {edit && (
        <Modal title="새 포토북" onClose={() => setEdit(null)}>
          <Field label="제목"><input value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} /></Field>
          <Field label="설명"><textarea value={edit.description} onChange={(e) => setEdit({ ...edit, description: e.target.value })} /></Field>
          <Field label="연결할 여행">
            <select value={edit.trip_id} onChange={(e) => setEdit({ ...edit, trip_id: e.target.value })}>
              <option value="">없음</option>{trips.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
            </select>
          </Field>
          <div className="actions"><button disabled={!edit.title} onClick={create}>만들기</button></div>
        </Modal>
      )}
    </div>
  )
}

function BookCard({ book }: { book: Photobook }) {
  const [cover, setCover] = useState<string[]>([])
  useEffect(() => {
    supabase.from('photobook_pages').select('photo_id').eq('photobook_id', book.id).order('position').limit(1)
      .then(({ data }) => setCover((data ?? []).map((d) => d.photo_id)))
  }, [book.id])
  const photos = usePhotos(cover)
  const urls = useThumbUrls(photos)
  const url = photos[0] && urls[photos[0].thumb_path ?? '']
  return (
    <Link to={`/photobooks/${book.id}`} className="card book">
      <div className="cover">{url ? <img src={url} alt="" /> : '📖'}</div>
      <h3>{book.title}</h3>
    </Link>
  )
}

export function PhotobookView() {
  const { id } = useParams()
  const family = useFamily()
  const nav = useNavigate()
  const books = useRows<Photobook>('photobooks')
  const pagesQ = useRows<PhotobookPage>('photobook_pages', { order: 'position', ascending: true, eq: ['photobook_id', id!] })
  const links = useRows<AlbumLink>('album_links').rows
  const trips = useRows<Trip>('trips').rows
  const pages = pagesQ.rows
  const photos = usePhotos(pages.map((p) => p.photo_id))
  const best = useBestUrls(photos)
  const [choosing, setChoosing] = useState(false)
  const [editing, setEditing] = useState(false)
  const [picked, setPicked] = useState<string[]>([])
  const book = books.rows.find((b) => b.id === id)
  if (!book) return <p className="hint">불러오는 중…</p>

  const byId = new Map(photos.map((p) => [p.id, p]))
  const album = links.find((l) => l.id === book.album_link_id)
  const trip = trips.find((t) => t.id === book.trip_id)

  const addPages = async () => {
    const existing = new Set(pages.map((p) => p.photo_id))
    const start = pages.length ? Math.max(...pages.map((p) => p.position)) + 1 : 0
    const rows = picked.filter((pid) => !existing.has(pid)).map((photo_id, i) => ({
      family_id: family.id, photobook_id: book.id, photo_id, position: start + i,
    }))
    if (rows.length) await supabase.from('photobook_pages').insert(rows)
    setPicked([]); setChoosing(false); pagesQ.reload()
  }
  const move = async (idx: number, dir: -1 | 1) => {
    const a = pages[idx], b = pages[idx + dir]
    if (!a || !b) return
    await Promise.all([
      supabase.from('photobook_pages').update({ position: b.position }).eq('id', a.id),
      supabase.from('photobook_pages').update({ position: a.position }).eq('id', b.id),
    ])
    pagesQ.reload()
  }
  const caption = async (pg: PhotobookPage, text: string) => {
    await supabase.from('photobook_pages').update({ caption: text || null }).eq('id', pg.id)
  }

  return (
    <div className="photobook">
      <div className="no-print"><Link to="/photobooks">← 포토북 목록</Link></div>
      <header className="book-head">
        <h1>{book.title}</h1>
        {book.description && <p>{book.description}</p>}
        {trip && <p className="hint">✈️ <Link to={`/trips/${trip.id}`}>{trip.title}</Link></p>}
        {album && <p className="no-print"><a href={album.url} target="_blank" rel="noreferrer">📷 구글포토에서 원본 보기: {album.title}</a></p>}
      </header>

      <div className="no-print toolbar">
        <button onClick={() => setChoosing(true)}>+ 사진 추가</button>
        <button className="secondary" onClick={() => setEditing(!editing)}>{editing ? '편집 끝' : '편집'}</button>
        <button className="secondary" onClick={() => window.print()}>인쇄 / PDF</button>
        <select value={book.album_link_id ?? ''} onChange={async (e) => {
          await supabase.from('photobooks').update({ album_link_id: e.target.value || null }).eq('id', book.id); books.reload()
        }}>
          <option value="">공유앨범 연결 안 함</option>{links.map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}
        </select>
      </div>

      {!pages.length && <Empty>사진을 추가해 포토북을 채워보세요.</Empty>}
      <div className="pages">
        {pages.map((pg, i) => {
          const ph = byId.get(pg.photo_id)
          return (
            <figure key={pg.id} className="page">
              {ph && best[ph.id] ? <img src={best[ph.id]} alt={ph.filename ?? ''} /> : <div className="thumb-ph big">📷</div>}
              {editing ? (
                <div className="page-edit">
                  <input defaultValue={pg.caption ?? ''} placeholder="캡션" onBlur={(e) => caption(pg, e.target.value)} />
                  <button className="ghost" onClick={() => move(i, -1)} disabled={i === 0}>↑</button>
                  <button className="ghost" onClick={() => move(i, 1)} disabled={i === pages.length - 1}>↓</button>
                  <button className="ghost" onClick={async () => { await supabase.from('photobook_pages').delete().eq('id', pg.id); pagesQ.reload() }}>🗑</button>
                </div>
              ) : (
                <figcaption>{pg.caption}{ph?.taken_at && <span className="hint"> {fmt(ph.taken_at)}</span>}</figcaption>
              )}
            </figure>
          )
        })}
      </div>

      {editing && (
        <div className="no-print">
          <hr />
          <button className="danger" onClick={async () => { if (confirm('포토북을 삭제할까요? (구글포토 원본과 다른 기록의 사진은 그대로입니다)')) { await supabase.from('photobooks').delete().eq('id', book.id); nav('/photobooks') } }}>포토북 삭제</button>
        </div>
      )}
      {choosing && <PhotoChooser value={picked} onChange={setPicked} onClose={addPages} />}
    </div>
  )
}
