/**
 * 참고 이미지 칸 (부동산 등): 계약서·등기부·집 사진을 올려 두고 눌러서 크게 보기
 * - 고르는 즉시 올림 (긴 변 3000px, 글씨가 읽히는 화질 + 400px 썸네일), photos/thumbs 버킷의 가족 폴더
 * - 저장하지 않고 닫으면 새로 올린 파일은 지우고, 저장할 때 뺀 파일을 지움 (discardNew / purgeRemoved)
 */
import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { extOf, makeSsokVersions } from '../lib/image'
import { signThumbs } from '../lib/thumbs'

export type RefImage = { full: string; thumb: string; name?: string }

export async function removeImageFiles(imgs: RefImage[]) {
  if (!imgs.length) return
  await supabase.storage.from('photos').remove(imgs.map((i) => i.full))
  await supabase.storage.from('thumbs').remove(imgs.map((i) => i.thumb))
}

/** 원래 목록과 비교: 저장 후엔 빠진 것 지우기, 취소면 새로 생긴 것 지우기 */
export const purgeRemoved = (before: RefImage[], after: RefImage[]) => removeImageFiles(before.filter((b) => !after.some((a) => a.full === b.full)))
export const discardNew = (before: RefImage[], after: RefImage[]) => removeImageFiles(after.filter((a) => !before.some((b) => b.full === a.full)))

export function useImageUrls(imgs: RefImage[], kind: 'thumb' | 'full' = 'thumb') {
  const [urls, setUrls] = useState<Record<string, string>>({})
  const key = imgs.map((i) => i[kind]).join('|')
  useEffect(() => {
    const paths = imgs.map((i) => i[kind])
    if (!paths.length) return
    let alive = true
    signThumbs(paths, kind === 'thumb' ? 'thumbs' : 'photos').then((u) => alive && setUrls(u))
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return urls
}

/** 큰 이미지를 새 탭으로 (서명 주소는 1시간) */
export async function openImage(img: RefImage) {
  const w = window.open('', '_blank')
  const u = (await signThumbs([img.full], 'photos'))[img.full]
  if (w && u) w.location.href = u
}

export default function RefImages({ familyId, value, onChange }: { familyId: string; value: RefImage[]; onChange: (v: RefImage[]) => void }) {
  const urls = useImageUrls(value)
  const [status, setStatus] = useState('')

  const add = async (files: FileList | null) => {
    if (!files?.length) return
    let list = value
    const failed: string[] = []
    for (const [i, f] of [...files].entries()) {
      setStatus(`올리는 중 ${i + 1}/${files.length}`)
      try {
        const v = await makeSsokVersions(f)
        const base = `${familyId}/realestate-${crypto.randomUUID()}`
        const full = `${base}.${extOf(v.view)}`; const thumb = `${base}.${extOf(v.thumb)}`
        const a = await supabase.storage.from('photos').upload(full, v.view, { contentType: v.view.type })
        if (a.error) throw a.error
        const b = await supabase.storage.from('thumbs').upload(thumb, v.thumb, { contentType: v.thumb.type })
        if (b.error) throw b.error
        list = [...list, { full, thumb, name: f.name }]
        onChange(list)
      } catch (e) {
        console.error(e); failed.push(f.name)
      }
    }
    setStatus(failed.length ? `${failed.length}장 실패 (${failed.join(', ')}). HEIC면 JPEG로 바꿔 주세요.` : '')
  }


  return (
    <div className="field">
      <span>참고 이미지 <small className="hint">계약서·등기부·집 사진 등</small></span>
      <div className="ref-imgs">
        {value.map((img) => (
          <div key={img.full} className="ref-img">
            <button type="button" className="thumb" onClick={() => openImage(img)} title={img.name}>{urls[img.thumb] ? <img src={urls[img.thumb]} alt={img.name ?? ''} /> : <span className="thumb-ph">🖼️</span>}</button>
            <button type="button" className="ref-x" aria-label="빼기" onClick={() => onChange(value.filter((x) => x.full !== img.full))}>✕</button>
          </div>
        ))}
        <label className="thumb ref-add">＋<input type="file" accept="image/*" multiple hidden onChange={(e) => { add(e.target.files); e.target.value = '' }} /></label>
      </div>
      {status && <small className="hint">{status}</small>}
    </div>
  )
}

/** 카드에 작게 보여 주는 썸네일 줄 */
export function RefThumbs({ images }: { images: RefImage[] }) {
  const shown = images.slice(0, 4)
  const urls = useImageUrls(shown)
  if (!images.length) return null
  return (
    <div className="ref-strip">
      {shown.map((i) => urls[i.thumb] ? <img key={i.thumb} src={urls[i.thumb]} alt="" /> : <span key={i.thumb} className="thumb-ph">🖼️</span>)}
      {images.length > 4 && <small className="hint">+{images.length - 4}</small>}
    </div>
  )
}

/** 조회 화면용: 썸네일 격자, 누르면 크게 */
export function RefGallery({ images }: { images: RefImage[] }) {
  const urls = useImageUrls(images)
  if (!images.length) return null
  return (
    <div className="ref-imgs">
      {images.map((img) => (
        <button key={img.full} type="button" className="thumb" onClick={() => openImage(img)} title={img.name}>
          {urls[img.thumb] ? <img src={urls[img.thumb]} alt={img.name ?? ''} /> : <span className="thumb-ph">🖼️</span>}
        </button>
      ))}
    </div>
  )
}
