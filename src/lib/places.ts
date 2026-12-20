import { supabase } from './supabase'

export const PLACE_CATS = ['맛집', '카페', '놀거리', '여행지', '숙소', '쇼핑', '병원', '기타'] as const
export const CAT_ICON: Record<string, string> = { 맛집: '🍽️', 카페: '☕', 놀거리: '🎡', 여행지: '🏞️', 숙소: '🏨', 쇼핑: '🛍️', 병원: '🏥', 기타: '📍' }

/** 종류 아래 세부 종류. 놀거리·여행지는 위 단계(가볼 곳/다녀온 곳 옆)로 보여 주고, 걸러 볼 때는 이 세부 종류를 씀 */
export const PLACE_KINDS: Record<string, string[]> = {
  놀거리: ['과학관', '미술관·박물관', '실내 놀이·스포츠', '체험·공방', '테마파크·동물원', '공연·축제'],
  여행지: ['바다·해변', '공원·산책', '전망·탈것', '산·계곡·숲', '거리·시장', '명소·유적'],
  맛집: ['한식', '중식', '일식', '양식', '고기', '해산물', '분식·간식'],
  카페: ['베이커리', '디저트', '뷰 카페', '키즈 카페'],
  숙소: ['호텔·리조트', '펜션·풀빌라', '캠핑·글램핑'],
}
export const kindOf = (p: { kind?: string | null; category: string }) => p.kind || p.category

export type Place = {
  id: string; family_id: string; name: string; category: string; region: string | null; address: string | null
  phone: string | null; hours: string | null; website: string | null; map_url: string | null; summary: string | null
  highlights: string[]; tips: string | null; tags: string[]; memo: string | null
  status: 'want' | 'visited'; rating: number | null; visited_on: string | null
  sources: { title: string; url: string }[]; info_checked_at: string | null; created_at: string
  lat: number | null; lng: number | null
  /** 세부 종류 (예: 과학관, 전망·탈것) */
  kind: string | null
}

/** 후보: 카카오 검색이면 phone·map_url까지 있음 */
export type PlaceCandidate = { name: string; category: string; region: string; address: string; summary: string; phone?: string; map_url?: string; lat?: number | null; lng?: number | null }
export type PlaceDetail = {
  name: string; category: string; kind: string; region: string; address: string; phone: string; hours: string; website: string
  summary: string; highlights: string[]; tips: string; tags: string[]; sources: { title: string; url: string }[]
  /** false면 구글 검색 없이 AI 지식만으로 채운 것 (틀릴 수 있음) */
  grounded: boolean
}

/** 너무 오래 걸리면(기본 120초) 멈춘 것으로 보고 오류 */
async function call<T>(body: Record<string, unknown>, timeoutSec = 120): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('응답이 너무 오래 걸려요. 잠시 뒤 다시 해 주세요')), timeoutSec * 1000) })
  const { data, error } = await Promise.race([supabase.functions.invoke('place-info', { body }), timeout]).finally(() => clearTimeout(timer))
  if (error) {
    let msg = error.message
    const res = (error as { context?: Response }).context
    try { msg = (await res?.clone().json())?.error ?? msg } catch {
      // 함수가 JSON 없이 끝난 경우 (시간·자원 한도 등)
      if (res?.status === 546 || res?.status === 504) msg = 'AI 응답이 너무 늦어 중간에 끊겼어요. 다시 해 주세요'
      else if (res?.status) msg = `서버 오류 (${res.status}). 다시 해 주세요`
    }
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

/** 주소에서 고르기 쉬운 지역 이름: 특별·광역시는 "서울"·"부산", 그 밖은 시·군 ("강릉", "제주", "가평") */
export function areaOf(p: { address: string | null; region: string | null }) {
  const t = (p.address || p.region || '').trim().split(/\s+/)
  if (!t[0]) return ''
  const metro = t[0].match(/^(서울|부산|대구|인천|광주|대전|울산|세종)/)
  if (metro) return metro[1]
  const sigun = (t[1] ?? '').replace(/(시|군)$/, '')
  if (sigun === '광주') return '경기 광주' // 광주광역시와 구분
  return sigun || t[0].replace(/(특별자치도|도)$/, '')
}

/** 두 좌표 사이 거리(km) */
export function distKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2
  return 12742 * Math.asin(Math.sqrt(h))
}

const q = (p: { name: string; address?: string | null }) => encodeURIComponent(`${p.name} ${p.address ?? ''}`.trim())
export const naverMap = (p: { name: string; address?: string | null }) => `https://map.naver.com/p/search/${q(p)}`
export const kakaoMap = (p: { name: string; address?: string | null; map_url?: string | null }) => p.map_url || `https://map.kakao.com/link/search/${q(p)}`
