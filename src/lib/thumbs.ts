import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import type { PhotoRef } from './types'

// 비공개 버킷의 썸네일은 서명된 URL로 봅니다. 1시간짜리를 만들어 캐시합니다.
const cache = new Map<string, { url: string; expires: number }>()
const TTL = 3600

export async function signThumbs(paths: string[]) {
  const now = Date.now()
  const need = [...new Set(paths)].filter((p) => (cache.get(p)?.expires ?? 0) < now + 60_000)
  if (need.length) {
    const { data } = await supabase.storage.from('thumbs').createSignedUrls(need, TTL)
    for (const d of data ?? []) if (d.signedUrl && d.path) cache.set(d.path, { url: d.signedUrl, expires: now + TTL * 1000 })
  }
  return Object.fromEntries(paths.map((p) => [p, cache.get(p)?.url ?? '']))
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
