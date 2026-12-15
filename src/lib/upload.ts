/**
 * 기기에서 사진 직접 올리기. 원본 대신 보기용(1600px)과 썸네일(400px)만 저장합니다. 기준은 lib/image.ts
 */
import { supabase } from './supabase'
import type { PhotoRef } from './types'
import { extOf, makeVersions } from './image'

export async function uploadPhotos(files: File[], familyId: string, onStatus: (msg: string) => void): Promise<PhotoRef[]> {
  const saved: PhotoRef[] = []
  const failed: string[] = []
  for (const [i, file] of files.entries()) {
    onStatus(`올리는 중 ${i + 1}/${files.length}`)
    try {
      const v = await makeVersions(file)
      const base = `${familyId}/${crypto.randomUUID()}`
      const fullPath = `${base}.${extOf(v.view)}`
      const thumbPath = `${base}.${extOf(v.thumb)}`
      const up1 = await supabase.storage.from('photos').upload(fullPath, v.view, { contentType: v.view.type })
      if (up1.error) throw up1.error
      const up2 = await supabase.storage.from('thumbs').upload(thumbPath, v.thumb, { contentType: v.thumb.type })
      if (up2.error) throw up2.error
      const { data, error } = await supabase.from('photo_refs').insert({
        family_id: familyId, source: 'upload', google_media_id: null,
        taken_at: new Date(file.lastModified).toISOString(), filename: file.name, mime_type: file.type || null,
        width: v.width, height: v.height, thumb_path: thumbPath, full_path: fullPath,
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
