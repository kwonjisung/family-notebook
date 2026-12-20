import { supabase } from './supabase'

export const PLACE_CATS = ['맛집', '카페', '놀거리', '여행지', '숙소', '쇼핑', '병원', '기타'] as const
export const CAT_ICON: Record<string, string> = { 맛집: '🍽️', 카페: '☕', 놀거리: '🎡', 여행지: '🏞️', 숙소: '🏨', 쇼핑: '🛍️', 병원: '🏥', 기타: '📍' }

export type Place = {
  id: string; family_id: string; name: string; category: string; region: string | null; address: string | null
  phone: string | null; hours: string | null; website: string | null; map_url: string | null; summary: string | null
  highlights: string[]; tips: string | null; tags: string[]; memo: string | null
  status: 'want' | 'visited'; rating: number | null; visited_on: string | null
  sources: { title: string; url: string }[]; info_checked_at: string | null; created_at: string
  lat: number | null; lng: number | null
}

/** 후보: 카카오 검색이면 phone·map_url까지 있음 */
export type PlaceCandidate = { name: string; category: string; region: string; address: string; summary: string; phone?: string; map_url?: string; lat?: number | null; lng?: number | null }
export type PlaceDetail = {
  name: string; category: string; region: string; address: string; phone: string; hours: string; website: string
  summary: string; highlights: string[]; tips: string; tags: string[]; sources: { title: string; url: string }[]
  /** false면 구글 검색 없이 AI 지식만으로 채운 것 (틀릴 수 있음) */
  grounded: boolean
}

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('place-info', { body })
  if (error) {
    let msg = error.message
    try { msg = (await (error as { context?: Response }).context?.json())?.error ?? msg } catch { /* noop */ }
    throw new Error(msg)
  }
  return data as T
}

export const searchPlaces = (query: string) =>
  call<{ candidates: PlaceCandidate[]; source: 'kakao' | 'gemini'; grounded: boolean }>({ mode: 'search', query })

export const placeDetail = (name: string, address: string, hint?: string) =>
  call<PlaceDetail>({ mode: 'detail', name, address, hint })

/** 지도 보기: 좌표 없는 장소들의 좌표 찾기 (카카오 주소 검색) */
export const geocodePlaces = (items: { id: string; name: string; address: string | null }[]) =>
  call<{ coords: { id: string; lat: number; lng: number }[] }>({ mode: 'geocode', items })

const q = (p: { name: string; address?: string | null }) => encodeURIComponent(`${p.name} ${p.address ?? ''}`.trim())
export const naverMap = (p: { name: string; address?: string | null }) => `https://map.naver.com/p/search/${q(p)}`
export const kakaoMap = (p: { name: string; address?: string | null; map_url?: string | null }) => p.map_url || `https://map.kakao.com/link/search/${q(p)}`
