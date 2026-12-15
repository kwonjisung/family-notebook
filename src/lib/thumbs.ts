import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import type { PhotoRef } from './types'

// 비공개 버킷의 썸네일은 서명된 URL로 봅니다. 1시간짜리를 만들어 캐시합니다.
const cache = new Map<string, { url: string; expires: number }>()
const TTL = 3600

export async function signThumbs(paths: string[], bucket = 'thumbs') {
  const now = Date.now()
  const need = [...new Set(paths)].filter((p) => (cache.get(bucket + p)?.expires ?? 0) < now + 60_000)
  if (need.length) {
    const { data } = await supabase.storage.from(bucket).createSignedUrls(need, TTL)
    for (const d of data ?? []) if (d.signedUrl && d.path) cache.set(bucket + d.path, { url: d.signedUrl, expires: now + TTL * 1000 })
  }
  return Object.fromEntries(paths.map((p) => [p, cache.get(bucket + p)?.url ?? '']))
}

export function useThumbUrls(photos: Pick<PhotoRef, 'thumb_path'>[]) {
  const [urls, setUrls] = useState<Record<string, string>>({})
  const key = photos.map((p) => p.thumb_path).join('|')
  useEffect(() => {
    const paths = photos.map((p) => p.thumb_path).filter((p): p is string => Boolean(p))
    if (!paths.length) return
    let alive = true
    signThumbs(paths).then((u) => alive && setUrls(u))
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return urls
}

/** 직접 올린 사진은 큰 이미지(photos 버킷), 구글포토 사진은 썸네일 주소를 사진 id별로 돌려줍니다 */
export function useBestUrls(photos: PhotoRef[]) {
  const thumbs = useThumbUrls(photos)
  const [full, setFull] = useState<Record<string, string>>({})
  const key = photos.map((p) => p.full_path ?? '').join('|')
  useEffect(() => {
    const paths = photos.map((p) => p.full_path).filter((p): p is string => Boolean(p))
    if (!paths.length) return
    let alive = true
    signThumbs(paths, 'photos').then((u) => alive && setFull(u))
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return Object.fromEntries(photos.map((p) => [p.id, (p.full_path && full[p.full_path]) || thumbs[p.thumb_path ?? ''] || '']))
}
