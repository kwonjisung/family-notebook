/**
 * 디자인 테마 6가지. 색은 index.css의 [data-theme=…] 변수로 정의.
 * 고른 테마는 이 기기(localStorage)와 내 계정(user_links.theme)에 저장 → 다른 기기에서도 같은 테마
 */
import { supabase } from './supabase'

export type ThemeId = 'night' | 'sunset' | 'ocean' | 'forest' | 'paper' | 'blossom'
export const THEMES: { id: ThemeId; name: string; desc: string; base: string; glow: [string, string]; accent: string; card: string }[] = [
  { id: 'night', name: '밤하늘 유리', desc: '보라·주황 빛 어두운 화면', base: '#141428', glow: ['#5b3f8f', '#b8562e'], accent: '#ffb36b', card: 'rgba(255,255,255,.12)' },
  { id: 'sunset', name: '노을', desc: '따뜻한 붉은 노을', base: '#24121c', glow: ['#c2410c', '#9d174d'], accent: '#ffd166', card: 'rgba(255,255,255,.12)' },
  { id: 'ocean', name: '깊은 바다', desc: '청록·남색 바다', base: '#08161f', glow: ['#0e7490', '#1e3a8a'], accent: '#5eead4', card: 'rgba(255,255,255,.12)' },
  { id: 'forest', name: '숲', desc: '차분한 초록 숲', base: '#0c1510', glow: ['#166534', '#57534e'], accent: '#bef264', card: 'rgba(255,255,255,.12)' },
  { id: 'paper', name: '종이', desc: '밝은 크림색 종이', base: '#f4eee3', glow: ['#f2d9b6', '#e6ddcd'], accent: '#c2410c', card: 'rgba(255,255,255,.8)' },
  { id: 'blossom', name: '벚꽃', desc: '밝은 분홍·연보라', base: '#fbf2f6', glow: ['#f9c6d9', '#c7d2fe'], accent: '#d6336c', card: 'rgba(255,255,255,.8)' },
]
const KEY = 'family-notebook:theme'

export function currentTheme(): ThemeId {
  const v = localStorage.getItem(KEY) as ThemeId | null
  return THEMES.some((t) => t.id === v) ? v! : 'night'
}

/** 화면에 적용 (저장 안 함) */
export function applyTheme(id: ThemeId) {
  const t = THEMES.find((x) => x.id === id) ?? THEMES[0]
  if (t.id === 'night') delete document.documentElement.dataset.theme
  else document.documentElement.dataset.theme = t.id
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t.base)
}

/** 고르기: 이 기기 + 내 계정에 저장 */
export async function setTheme(id: ThemeId) {
  localStorage.setItem(KEY, id)
  applyTheme(id)
  const uid = (await supabase.auth.getUser()).data.user?.id
  if (uid) await supabase.from('user_links').upsert({ user_id: uid, theme: id, updated_at: new Date().toISOString() })
}

/** 로그인 후: 계정에 저장된 테마가 있으면 그걸로 */
export async function syncThemeFromAccount() {
  const { data } = await supabase.from('user_links').select('theme').maybeSingle()
  const id = data?.theme as ThemeId | undefined
  if (id && THEMES.some((t) => t.id === id) && id !== currentTheme()) { localStorage.setItem(KEY, id); applyTheme(id) }
}
