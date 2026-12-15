/**
 * 기기에서 사진 직접 올리기.
 * 원본 그대로 올리면 무료 저장공간(1GB)이 금방 차기 때문에, 긴 변 1600px JPEG(장당 약 200~400KB)로 줄여서 저장하고
 * 목록용 400px 썸네일도 따로 만듭니다.
 */
import { supabase } from './supabase'
import type { PhotoRef } from './types'

const FULL_MAX = 1600
const THUMB_MAX = 400

async function resize(bmp: ImageBitmap, max: number, quality: number): Promise<Blob> {
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bmp.width * scale)
  canvas.height = Math.round(bmp.height * scale)
  canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height)
  return new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('이미지 변환 실패'))), 'image/jpeg', quality))
}

export async function uploadPhotos(files: File[], familyId: string, onStatus: (msg: string) => void): Promise<PhotoRef[]> {
  const saved: PhotoRef[] = []
  const failed: string[] = []
  for (const [i, file] of files.entries()) {
    onStatus(`올리는 중 ${i + 1}/${files.length}`)
    try {
      // imageOrientation: 휴대폰 사진이 옆으로 눕지 않게 EXIF 방향을 반영
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' })
      const [full, thumb] = await Promise.all([resize(bmp, FULL_MAX, 0.82), resize(bmp, THUMB_MAX, 0.75)])
      const name = `${familyId}/${crypto.randomUUID()}.jpg`
      const up1 = await supabase.storage.from('photos').upload(name, full, { contentType: 'image/jpeg' })
      if (up1.error) throw up1.error
      const up2 = await supabase.storage.from('thumbs').upload(name, thumb, { contentType: 'image/jpeg' })
      if (up2.error) throw up2.error
      const { data, error } = await supabase.from('photo_refs').insert({
        family_id: familyId, source: 'upload', google_media_id: null,
        taken_at: new Date(file.lastModified).toISOString(), filename: file.name, mime_type: 'image/jpeg',
        width: bmp.width, height: bmp.height, thumb_path: name, full_path: name,
      }).select().single()
      if (error) throw error
      saved.push(data as PhotoRef)
    } catch (e) {
      console.error(e)
      failed.push(`${file.name}: ${(e as Error).message}`)
    }
  }
  onStatus(failed.length
    ? `${saved.length}장 올림, ${failed.length}장 실패 (${failed.join(' / ')}). HEIC 사진이면 JPEG로 바꿔서 올려주세요.`
    : `${saved.length}장을 올렸습니다`)
  return saved
}
