import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useFamily } from '../lib/app'
import { useBestUrls, useThumbUrls } from '../lib/thumbs'
import { fmt } from '../lib/dates'
import { googleClientId, hasValidToken, pickPhotos, requestToken } from '../lib/googlePhotos'
import { uploadPhotos } from '../lib/upload'
import type { PhotoRef } from '../lib/types'
import { Modal } from './ui'

export function Thumb({ photo, url, onClick, selected, onZoom }: {
  photo: PhotoRef; url?: string; onClick?: () => void; selected?: boolean; onZoom?: () => void
}) {
  return (
    <div className="thumb-wrap">
      <button type="button" className={`thumb ${selected ? 'selected' : ''}`} onClick={onClick ?? onZoom}
        title={photo.filename ?? ''} disabled={!onClick && !onZoom}>
        {url ? <img src={url} alt={photo.filename ?? ''} loading="lazy" /> : <span className="thumb-ph">📷</span>}
      </button>
      {onClick && onZoom && <button type="button" className="zoom" onClick={onZoom} aria-label="크게 보기">🔍</button>}
      {photo.source === 'upload' && <span className="src-badge" title="직접 올린 사진">📤</span>}
    </div>
  )
}

/** 사진 크게 보기. 좌우로 넘기고, onRemove가 있으면 "이 사진 빼기" 버튼을 보여줍니다 */
export function Lightbox({ photos, index, onIndex, onClose, onRemove }: {
  photos: PhotoRef[]; index: number; onIndex: (i: number) => void; onClose: () => void; onRemove?: (p: PhotoRef) => void
}) {
  const photo = photos[index]
  const urls = useBestUrls(photo ? [photo] : [])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      if (e.key === 'ArrowLeft' && index > 0) onIndex(index - 1)
      if (e.key === 'ArrowRight' && index < photos.length - 1) onIndex(index + 1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [index, photos.length, onClose, onIndex])
  if (!photo) return null
  return (
    <div className="lightbox" onClick={onClose}>
      <div className="lb-body" onClick={(e) => e.stopPropagation()}>
        <div className="lb-img">
          {index > 0 && <button className="lb-nav left" onClick={() => onIndex(index - 1)} aria-label="이전">‹</button>}
          {urls[photo.id] ? <img src={urls[photo.id]} alt={photo.filename ?? ''} /> : <div className="thumb-ph big">📷</div>}
          {index < photos.length - 1 && <button className="lb-nav right" onClick={() => onIndex(index + 1)} aria-label="다음">›</button>}
        </div>
        <div className="lb-info">
          <div>
            <strong>{photo.filename ?? '사진'}</strong>
            <div className="hint">
              {photo.taken_at && `${fmt(photo.taken_at)} · `}{photo.width && photo.height ? `${photo.width}×${photo.height} · ` : ''}
              {photo.source === 'upload' ? '📤 직접 올린 사진' : photo.full_path ? '🔗 구글포토 (고화질 저장됨)' : '🔗 구글포토 (미리보기)'} · {index + 1}/{photos.length}
            </div>
            {photo.source !== 'upload' && !photo.full_path && (
              <div className="hint">글씨가 안 보이면 "고화질로 저장"을 켜고 구글포토에서 같은 사진을 다시 고르세요. 이 사진이 고화질로 바뀝니다.</div>
            )}
          </div>
          <div className="row">
            {onRemove && <button className="danger" onClick={() => onRemove(photo)}>이 사진 빼기</button>}
            <button onClick={onClose}>닫기</button>
          </div>
        </div>
      </div>
    </div>
  )
}

/** id 목록으로 사진 불러오기 */
export function usePhotos(ids: string[]) {
  const [photos, setPhotos] = useState<PhotoRef[]>([])
  const key = ids.join(',')
  useEffect(() => {
    if (!ids.length) { setPhotos([]); return }
    supabase.from('photo_refs').select('*').in('id', ids).then(({ data }) => {
      const byId = new Map((data ?? []).map((p) => [p.id, p as PhotoRef]))
      setPhotos(ids.map((i) => byId.get(i)).filter((p): p is PhotoRef => Boolean(p)))
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return photos
}

export function PhotoStrip({ ids, onRemove }: { ids: string[]; onRemove?: (id: string) => void }) {
  const photos = usePhotos(ids)
  const urls = useThumbUrls(photos)
  const [open, setOpen] = useState<number | null>(null)
  if (!photos.length) return null
  return (
    <div className="strip" onClick={(e) => e.stopPropagation()}>
      {photos.map((p, i) => <Thumb key={p.id} photo={p} url={urls[p.thumb_path ?? '']} onZoom={() => setOpen(i)} />)}
      {open !== null && (
        <Lightbox photos={photos} index={open} onIndex={setOpen} onClose={() => setOpen(null)}
          onRemove={onRemove && ((p) => { onRemove(p.id); setOpen(null) })} />
      )}
    </div>
  )
}

/** 구글포토 Picker 버튼. 두 번의 클릭(권한 → 창 열기)으로 나눠 팝업 차단을 피합니다. */
const HIRES_KEY = 'family-notebook:hires'

export function GooglePickButton({ onPicked }: { onPicked: (photos: PhotoRef[]) => void }) {
  const family = useFamily()
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const [authed, setAuthed] = useState(hasValidToken())
  const [hiRes, setHiRes] = useState(localStorage.getItem(HIRES_KEY) === '1')

  if (!googleClientId) return <p className="hint">구글포토 연동을 쓰려면 VITE_GOOGLE_CLIENT_ID를 설정하세요.</p>

  const connect = async () => {
    try { await requestToken(); setAuthed(true); setStatus('') } catch (e) { setStatus((e as Error).message) }
  }

  const pick = async () => {
    const popup = window.open('about:blank', 'gphotos-picker', 'width=1000,height=760')
    setBusy(true)
    try {
      const token = await requestToken()
      const photos = await pickPhotos(token, family.id, popup, setStatus, { hiRes })
      setStatus(photos.length ? `${photos.length}장을 ${hiRes ? '고화질로 ' : ''}연결했습니다` : '선택한 사진이 없습니다')
      onPicked(photos)
    } catch (e) {
      popup?.close()
      setStatus((e as Error).message)
    } finally { setBusy(false) }
  }

  return (
    <div className="gpick">
      {authed
        ? <button type="button" onClick={pick} disabled={busy}>📸 구글포토에서 고르기</button>
        : <button type="button" onClick={connect}>🔗 구글포토 연결하기</button>}
      <label className="check small">
        <input type="checkbox" checked={hiRes} onChange={(e) => { setHiRes(e.target.checked); localStorage.setItem(HIRES_KEY, e.target.checked ? '1' : '0') }} />
        고화질로 저장 (문서·영수증용)
      </label>
      {status && <p className="hint">{status}</p>}
    </div>
  )
}

/** 휴대폰·컴퓨터에서 사진 직접 올리기 */
export function UploadButton({ onUploaded }: { onUploaded: (photos: PhotoRef[]) => void }) {
  const family = useFamily()
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const onFiles = async (list: FileList | null) => {
    if (!list?.length) return
    setBusy(true)
    try { onUploaded(await uploadPhotos([...list], family.id, setStatus)) } finally { setBusy(false) }
  }
  return (
    <div className="gpick">
      <label className={`button-like secondary ${busy ? 'disabled' : ''}`}>
        📤 내 기기에서 올리기
        <input type="file" accept="image/*" multiple hidden disabled={busy} onChange={(e) => { onFiles(e.target.files); e.target.value = '' }} />
      </label>
      {status && <p className="hint">{status}</p>}
    </div>
  )
}

/** 두 가지 방법을 나란히 */
export function AddPhotoButtons({ onAdded }: { onAdded: (photos: PhotoRef[]) => void }) {
  return (
    <div className="add-photos">
      <GooglePickButton onPicked={onAdded} />
      <UploadButton onUploaded={onAdded} />
    </div>
  )
}

/** 이미 연결된 사진 + 구글포토에서 새로 고르기 + 직접 올리기 */
export function PhotoChooser({ value, onChange, onClose }: {
  value: string[]; onChange: (ids: string[]) => void; onClose: () => void
}) {
  const family = useFamily()
  const [all, setAll] = useState<PhotoRef[]>([])
  const urls = useThumbUrls(all)
  const load = () => supabase.from('photo_refs').select('*').eq('family_id', family.id)
    .order('taken_at', { ascending: false }).then(({ data }) => setAll((data ?? []) as PhotoRef[]))
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load() }, [family.id])

  const [zoom, setZoom] = useState<number | null>(null)
  const toggle = (id: string) => onChange(value.includes(id) ? value.filter((v) => v !== id) : [...value, id])

  return (
    <Modal title="사진 고르기" onClose={onClose}>
      <AddPhotoButtons onAdded={(ps) => { load(); onChange([...new Set([...value, ...ps.map((p) => p.id)])]) }} />
      <p className="hint">사진 보관함 ({all.length}장) — 눌러서 선택/해제, 🔍로 크게 보기</p>
      <div className="grid">
        {all.map((p, i) => <Thumb key={p.id} photo={p} url={urls[p.thumb_path ?? '']} selected={value.includes(p.id)} onClick={() => toggle(p.id)} onZoom={() => setZoom(i)} />)}
      </div>
      {zoom !== null && <Lightbox photos={all} index={zoom} onIndex={setZoom} onClose={() => setZoom(null)} />}
      <div className="actions"><button onClick={onClose}>완료 ({value.length}장)</button></div>
    </Modal>
  )
}

export function PhotoField({ value, onChange }: { value: string[]; onChange: (ids: string[]) => void }) {
  const [open, setOpen] = useState(false)
  return (
    <div>
      <PhotoStrip ids={value} onRemove={(id) => onChange(value.filter((v) => v !== id))} />
      {!!value.length && <p className="hint">사진을 누르면 크게 볼 수 있어요.</p>}
      <button type="button" className="secondary" onClick={() => setOpen(true)}>사진 추가 ({value.length})</button>
      {open && <PhotoChooser value={value} onChange={onChange} onClose={() => setOpen(false)} />}
    </div>
  )
}
