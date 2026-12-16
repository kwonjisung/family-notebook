import PhotoTabs from '../components/PhotoTabs'
import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { useFamily, useRows } from '../lib/app'
import { fmt } from '../lib/dates'
import { useBestUrls, useThumbUrls } from '../lib/thumbs'
import type { AlbumLink, PhotoRef } from '../lib/types'
import { Empty, Field, Modal, PageHeader } from '../components/ui'
import { AddPhotoButtons, Thumb } from '../components/Photos'

export default function PhotoLibrary() {
  const family = useFamily()
  const photos = useRows<PhotoRef>('photo_refs', { order: 'taken_at' })
  const links = useRows<AlbumLink>('album_links')
  const [detail, setDetail] = useState<PhotoRef | null>(null)
  const urls = useThumbUrls(photos.rows)
  const big = useBestUrls(detail ? [detail] : [])
  const [link, setLink] = useState<Partial<AlbumLink> | null>(null)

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
    const msg = p.source !== 'google'
      ? '이 사진을 삭제할까요? 직접 올린 사진이라 앱에서 완전히 지워지고, 이 사진이 들어간 포토북 페이지도 함께 빠집니다.'
      : '이 사진 연결을 지울까요? 구글포토 원본은 지워지지 않고, 이 사진이 들어간 포토북 페이지는 함께 빠집니다.'
    if (!confirm(msg)) return
    if (p.thumb_path) await supabase.storage.from('thumbs').remove([p.thumb_path])
    if (p.full_path) await supabase.storage.from('photos').remove([p.full_path])
    await supabase.from('photo_refs').delete().eq('id', p.id)
    setDetail(null); photos.reload()
  }

  return (
    <div>
      <PhotoTabs />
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

      <PageHeader title={`사진 보관함 (${photos.rows.length})`} />
      <AddPhotoButtons onAdded={() => photos.reload()} />
      <p className="hint">구글포토에서 고르든 기기에서 올리든, 휴대폰으로 보기 좋은 크기(긴 변 1600px, 장당 약 0.2~0.4MB)로 줄여서 저장합니다.</p>
      {!photos.rows.length && <Empty>아직 사진이 없습니다.</Empty>}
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
          {(big[detail.id] || urls[detail.thumb_path ?? '']) && <img className="detail-img" src={big[detail.id] || urls[detail.thumb_path ?? '']} alt="" />}
          <p>촬영: {fmt(detail.taken_at)} · {detail.width}×{detail.height} · {detail.mime_type}</p>
          <p className="hint">{detail.source === 'ssok' ? '쏙으로 저장한 고화질 사진입니다 (긴 변 3000px, 앱에 저장됨).' : detail.source === 'upload' ? '📤 기기에서 직접 올린 사진입니다 (앱에 저장됨).' : (detail.full_path ? '🔗 구글포토에서 가져온 사진 · 원본은 구글포토에 있고 앱에는 보기용(1600px)이 저장되어 있습니다.' : '🔗 예전에 작은 미리보기로만 저장된 사진입니다. 구글포토에서 같은 사진을 다시 고르면 선명하게 바뀝니다.')}</p>
          <div className="actions"><button className="danger" onClick={() => unlink(detail)}>{detail.source !== 'google' ? '삭제' : '연결 해제'}</button></div>
        </Modal>
      )}
    </div>
  )
}
