import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { useFamily, useRows } from '../lib/app'
import { fmt } from '../lib/dates'
import { useThumbUrls } from '../lib/thumbs'
import type { AlbumLink, PhotoRef } from '../lib/types'
import { Empty, Field, Modal, PageHeader } from '../components/ui'
import { GooglePickButton, Thumb } from '../components/Photos'

export default function PhotoLibrary() {
  const family = useFamily()
  const photos = useRows<PhotoRef>('photo_refs', { order: 'taken_at' })
  const links = useRows<AlbumLink>('album_links')
  const urls = useThumbUrls(photos.rows)
  const [link, setLink] = useState<Partial<AlbumLink> | null>(null)
  const [detail, setDetail] = useState<PhotoRef | null>(null)

  const saveLink = async () => {
    const row = { title: link!.title, url: link!.url, note: link!.note || null, family_id: family.id }
    if (!/^https:\/\/(photos\.app\.goo\.gl|photos\.google\.com)\//.test(row.url ?? '')) {
      if (!confirm('구글포토 링크가 아닌 것 같습니다. 그래도 저장할까요?')) return
    }
    if (link!.id) await supabase.from('album_links').update(row).eq('id', link!.id)
    else await supabase.from('album_links').insert(row)
    setLink(null); links.reload()
  }

  const unlink = async (p: PhotoRef) => {
    if (!confirm('이 사진 연결을 지울까요? 구글포토 원본은 지워지지 않고, 이 사진이 들어간 포토북 페이지는 함께 빠집니다.')) return
    if (p.thumb_path) await supabase.storage.from('thumbs').remove([p.thumb_path])
    await supabase.from('photo_refs').delete().eq('id', p.id)
    setDetail(null); photos.reload()
  }

  return (
    <div>
      <PageHeader title="구글포토 공유앨범" action={<button className="secondary" onClick={() => setLink({ title: '', url: '' })}>+ 링크</button>} />
      <p className="hint">구글포토 앱에서 앨범 → 공유 → 링크 복사 후 붙여넣으세요. 원본 사진은 이 링크로 봅니다.</p>
      <ul className="list card">
        {links.rows.map((l) => (
          <li key={l.id}>
            <a href={l.url} target="_blank" rel="noreferrer">📷 {l.title}</a>
            <button className="ghost" onClick={() => setLink(l)}>✎</button>
          </li>
        ))}
        {!links.rows.length && <li className="hint">아직 공유앨범 링크가 없습니다.</li>}
      </ul>

      <PageHeader title={`연결된 사진 (${photos.rows.length})`} />
      <GooglePickButton onPicked={() => photos.reload()} />
      {!photos.rows.length && <Empty>구글포토에서 사진을 고르면 작은 미리보기와 정보만 저장됩니다.</Empty>}
      <div className="grid">
        {photos.rows.map((p) => <Thumb key={p.id} photo={p} url={urls[p.thumb_path ?? '']} onClick={() => setDetail(p)} />)}
      </div>

      {link && (
        <Modal title="공유앨범 링크" onClose={() => setLink(null)}>
          <Field label="이름"><input value={link.title ?? ''} onChange={(e) => setLink({ ...link, title: e.target.value })} /></Field>
          <Field label="링크"><input value={link.url ?? ''} onChange={(e) => setLink({ ...link, url: e.target.value })} placeholder="https://photos.app.goo.gl/..." /></Field>
          <Field label="메모"><input value={link.note ?? ''} onChange={(e) => setLink({ ...link, note: e.target.value })} /></Field>
          <div className="actions">
            {link.id && <button className="danger" onClick={async () => { await supabase.from('album_links').delete().eq('id', link.id!); setLink(null); links.reload() }}>삭제</button>}
            <button disabled={!link.title || !link.url} onClick={saveLink}>저장</button>
          </div>
        </Modal>
      )}
      {detail && (
        <Modal title={detail.filename ?? '사진'} onClose={() => setDetail(null)}>
          {urls[detail.thumb_path ?? ''] && <img className="detail-img" src={urls[detail.thumb_path ?? '']} alt="" />}
          <p>촬영: {fmt(detail.taken_at)} · {detail.width}×{detail.height} · {detail.mime_type}</p>
          <p className="hint">원본은 구글포토에 있습니다. 앱에는 미리보기(최대 400px)만 저장됩니다.</p>
          <div className="actions"><button className="danger" onClick={() => unlink(detail)}>연결 해제</button></div>
        </Modal>
      )}
    </div>
  )
}
