/**
 * Google Photos Picker API 연동
 *
 * 2025년 4월부터 Library API로는 사용자의 기존 사진을 읽을 수 없어서 Picker API를 씁니다.
 * - 사용자가 구글이 띄워준 창에서 사진을 고르면, 앱은 그 사진의 id/메타데이터와 baseUrl을 받습니다.
 * - baseUrl은 60분 뒤 만료되므로, 고른 직후 작은 썸네일(최대 400px)만 만들어 저장합니다.
 * - 원본은 계속 구글포토에만 있습니다.
 */
import { supabase } from './supabase'
import type { PhotoRef } from './types'

const SCOPE = 'https://www.googleapis.com/auth/photospicker.mediaitems.readonly'
const API = 'https://photospicker.googleapis.com/v1'
const THUMB_MAX = 400
/** 문서·영수증 글씨가 읽히는 크기 */
const HIRES_MAX = 2048

type TokenResponse = { access_token?: string; expires_in?: number; error?: string }
type TokenClient = { requestAccessToken: (o?: { prompt?: string }) => void }
declare global {
  interface Window {
    google?: { accounts: { oauth2: { initTokenClient: (cfg: {
      client_id: string; scope: string; callback: (r: TokenResponse) => void
      error_callback?: (e: { type: string }) => void
    }) => TokenClient } } }
  }
}

let cached: { token: string; expires: number } | null = null

export const googleClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined

/** 앱 시작 시 미리 불러 두어야 클릭 직후 로그인 팝업이 차단되지 않습니다. */
export function loadGis(): Promise<void> {
  if (window.google?.accounts) return Promise.resolve()
  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-gis]')
    const s = existing ?? document.createElement('script')
    s.addEventListener('load', () => resolve())
    s.addEventListener('error', () => reject(new Error('Google 로그인 스크립트를 불러오지 못했습니다')))
    if (!existing) {
      s.src = 'https://accounts.google.com/gsi/client'
      s.async = true
      s.dataset.gis = '1'
      document.head.appendChild(s)
    }
  })
}

export function hasValidToken() {
  return cached !== null && cached.expires > Date.now() + 60_000
}

/** 버튼 클릭 핸들러 안에서 바로 호출해야 팝업이 열립니다. */
export function requestToken(): Promise<string> {
  if (hasValidToken()) return Promise.resolve(cached!.token)
  if (!googleClientId) return Promise.reject(new Error('VITE_GOOGLE_CLIENT_ID가 설정되지 않았습니다'))
  if (!window.google?.accounts) return Promise.reject(new Error('Google 스크립트가 아직 로드되지 않았습니다. 잠시 후 다시 눌러주세요'))
  return new Promise((resolve, reject) => {
    const client = window.google!.accounts.oauth2.initTokenClient({
      client_id: googleClientId,
      scope: SCOPE,
      callback: (r) => {
        if (!r.access_token) return reject(new Error(r.error ?? '구글포토 권한을 받지 못했습니다'))
        cached = { token: r.access_token, expires: Date.now() + (r.expires_in ?? 3600) * 1000 }
        resolve(r.access_token)
      },
      error_callback: (e) => reject(new Error(e.type === 'popup_closed' ? '로그인 창이 닫혔습니다' : `로그인 오류: ${e.type}`)),
    })
    client.requestAccessToken()
  })
}

async function api<T>(token: string, path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...init?.headers },
  })
  if (!res.ok) throw new Error(`Google Photos API ${res.status}: ${await res.text()}`)
  return res.status === 204 ? (undefined as T) : res.json()
}

type Session = {
  id: string; pickerUri: string; mediaItemsSet?: boolean
  pollingConfig?: { pollInterval?: string; timeoutIn?: string }
}
type PickedMediaItem = {
  id: string; createTime?: string; type?: 'PHOTO' | 'VIDEO'
  mediaFile: {
    baseUrl: string; mimeType?: string; filename?: string
    mediaFileMetadata?: { width?: number; height?: number }
  }
}

const seconds = (d?: string, fallback = 5) => (d ? parseFloat(d) : fallback)
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/**
 * 사진 고르기 전체 흐름.
 * popup: 클릭 핸들러에서 미리 열어 둔 빈 창 (팝업 차단 회피용)
 */
export async function pickPhotos(
  token: string,
  familyId: string,
  popup: Window | null,
  onStatus: (msg: string) => void,
  opts: { hiRes?: boolean } = {},
): Promise<PhotoRef[]> {
  const session = await api<Session>(token, '/sessions', { method: 'POST', body: '{}' })
  const pickerUrl = `${session.pickerUri}/autoclose`
  if (popup && !popup.closed) popup.location.href = pickerUrl
  else window.open(pickerUrl, '_blank')

  onStatus('구글포토 창에서 사진을 고르고 "완료"를 눌러주세요…')
  const interval = seconds(session.pollingConfig?.pollInterval) * 1000
  const deadline = Date.now() + seconds(session.pollingConfig?.timeoutIn, 1800) * 1000
  let s = session
  while (!s.mediaItemsSet) {
    if (Date.now() > deadline) throw new Error('사진 선택 시간이 초과되었습니다')
    await sleep(interval)
    s = await api<Session>(token, `/sessions/${session.id}`)
  }

  const items: PickedMediaItem[] = []
  let pageToken = ''
  do {
    const q = new URLSearchParams({ sessionId: session.id, pageSize: '100' })
    if (pageToken) q.set('pageToken', pageToken)
    const page = await api<{ mediaItems?: PickedMediaItem[]; nextPageToken?: string }>(token, `/mediaItems?${q}`)
    items.push(...(page.mediaItems ?? []))
    pageToken = page.nextPageToken ?? ''
  } while (pageToken)

  const saved: PhotoRef[] = []
  for (const [i, item] of items.entries()) {
    onStatus(`${opts.hiRes ? '고화질로 ' : ''}저장하는 중 ${i + 1}/${items.length}`)
    saved.push(await saveItem(token, familyId, item, opts.hiRes))
  }
  api(token, `/sessions/${session.id}`, { method: 'DELETE' }).catch(() => {})
  return saved
}

/** baseUrl에서 지정한 크기로 이미지 받기. 브라우저에서 막히면 Edge Function으로 대신 받음 */
async function fetchSized(token: string, item: PickedMediaItem, size: number): Promise<Blob> {
  const suffix = `=w${size}-h${size}${item.type === 'VIDEO' ? '-no' : ''}`
  const url = item.mediaFile.baseUrl + suffix
  try {
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } })
    if (res.ok) return await res.blob()
  } catch {
    // CORS로 막히면 아래로
  }
  const { data, error } = await supabase.functions.invoke('photo-thumb', { body: { url, token } })
  if (error) throw new Error(`사진을 받지 못했습니다: ${error.message}`)
  return data as Blob
}

async function shrink(blob: Blob, max: number, quality: number): Promise<Blob> {
  const bmp = await createImageBitmap(blob)
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bmp.width * scale)
  canvas.height = Math.round(bmp.height * scale)
  canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height)
  return new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('이미지 변환 실패'))), 'image/jpeg', quality))
}

/**
 * 고른 사진 저장. 항상 400px 썸네일을 만들고, hiRes면 긴 변 2048px 고화질본도 photos 버킷에 저장합니다.
 * 이미 연결된 사진을 hiRes로 다시 고르면 고화질본만 추가합니다.
 */
async function saveItem(token: string, familyId: string, item: PickedMediaItem, hiRes = false): Promise<PhotoRef> {
  const { data: existing } = await supabase.from('photo_refs').select('*')
    .eq('family_id', familyId).eq('google_media_id', item.id).maybeSingle()
  const needThumb = !existing?.thumb_path
  const needFull = hiRes && item.type !== 'VIDEO' && !existing?.full_path
  if (existing && !needThumb && !needFull) return existing as PhotoRef

  const path = `${familyId}/${crypto.randomUUID()}.jpg`
  let thumbPath = existing?.thumb_path ?? null
  let fullPath = existing?.full_path ?? null
  if (needFull) {
    // 큰 이미지 하나 받아서 고화질본과 썸네일을 둘 다 만든다
    const big = await fetchSized(token, item, HIRES_MAX)
    const full = await shrink(big, HIRES_MAX, 0.88)
    const up = await supabase.storage.from('photos').upload(path, full, { contentType: 'image/jpeg' })
    if (up.error) throw up.error
    fullPath = path
    if (needThumb) {
      const t = await shrink(big, THUMB_MAX, 0.75)
      const up2 = await supabase.storage.from('thumbs').upload(path, t, { contentType: 'image/jpeg' })
      if (up2.error) throw up2.error
      thumbPath = path
    }
  } else if (needThumb) {
    const t = await shrink(await fetchSized(token, item, THUMB_MAX * 2), THUMB_MAX, 0.75)
    const up = await supabase.storage.from('thumbs').upload(path, t, { contentType: 'image/jpeg' })
    if (up.error) throw up.error
    thumbPath = path
  }

  const meta = item.mediaFile.mediaFileMetadata
  const { data, error } = await supabase.from('photo_refs').upsert({
    family_id: familyId,
    google_media_id: item.id,
    source: 'google',
    taken_at: item.createTime ?? null,
    filename: item.mediaFile.filename ?? null,
    mime_type: item.mediaFile.mimeType ?? null,
    width: meta?.width ? Number(meta.width) : null,
    height: meta?.height ? Number(meta.height) : null,
    thumb_path: thumbPath,
    full_path: fullPath,
  }, { onConflict: 'family_id,google_media_id' }).select().single()
  if (error) throw error
  return data as PhotoRef
}
