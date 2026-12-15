import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useFamily } from '../lib/app'
import { useThumbUrls } from '../lib/thumbs'
import { googleClientId, hasValidToken, pickPhotos, requestToken } from '../lib/googlePhotos'
import { uploadPhotos } from '../lib/upload'
import type { PhotoRef } from '../lib/types'
import { Modal } from './ui'

export function Thumb({ photo, url, onClick, selected }: {
  photo: PhotoRef; url?: string; onClick?: () => void; selected?: boolean
}) {
  return (
    <button type="button" className={`thumb ${selected ? 'selected' : ''}`} onClick={onClick}
      title={photo.filename ?? ''} disabled={!onClick}>
      {url ? <img src={url} alt={photo.filename ?? ''} loading="lazy" /> : <span className="thumb-ph">📷</span>}
    </button>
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

export function PhotoStrip({ ids }: { ids: string[] }) {
  const photos = usePhotos(ids)
  const urls = useThumbUrls(photos)
  if (!photos.length) return null
  return <div className="strip">{photos.map((p) => <Thumb key={p.id} photo={p} url={urls[p.thumb_path ?? '']} />)}</div>
}

/** 구글포토 Picker 버튼. 두 번의 클릭(권한 → 창 열기)으로 나눠 팝업 차단을 피합니다. */
export function GooglePickButton({ onPicked }: { onPicked: (photos: PhotoRef[]) => void }) {
  const family = useFamily()
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const [authed, setAuthed] = useState(hasValidToken())

  if (!googleClientId) return <p className="hint">구글포토 연동을 쓰려면 VITE_GOOGLE_CLIENT_ID를 설정하세요.</p>

  const connect = async () => {
    try { await requestToken(); setAuthed(true); setStatus('') } catch (e) { setStatus((e as Error).message) }
  }

  const pick = async () => {
    const popup = window.open('about:blank', 'gphotos-picker', 'width=1000,height=760')
    setBusy(true)
    try {
      const token = await requestToken()
      const photos = await pickPhotos(token, family.id, popup, setStatus)
      setStatus(photos.length ? `${photos.length}장을 연결했습니다` : '선택한 사진이 없습니다')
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

  const toggle = (id: string) => onChange(value.includes(id) ? value.filter((v) => v !== id) : [...value, id])

  return (
    <Modal title="사진 고르기" onClose={onClose}>
      <AddPhotoButtons onAdded={(ps) => { load(); onChange([...new Set([...value, ...ps.map((p) => p.id)])]) }} />
      <p className="hint">사진 보관함 ({all.length}장) — 눌러서 선택/해제</p>
      <div className="grid">
        {all.map((p) => <Thumb key={p.id} photo={p} url={urls[p.thumb_path ?? '']} selected={value.includes(p.id)} onClick={() => toggle(p.id)} />)}
      </div>
      <div className="actions"><button onClick={onClose}>완료 ({value.length}장)</button></div>
    </Modal>
  )
}

export function PhotoField({ value, onChange }: { value: string[]; onChange: (ids: string[]) => void }) {
  const [open, setOpen] = useState(false)
  return (
    <div>
      <PhotoStrip ids={value} />
      <button type="button" className="secondary" onClick={() => setOpen(true)}>사진 추가 ({value.length})</button>
      {open && <PhotoChooser value={value} onChange={onChange} onClose={() => setOpen(false)} />}
    </div>
  )
}
