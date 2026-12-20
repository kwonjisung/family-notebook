import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import { useFamily } from './app'

export type RecordCounts = { entries: number | null; want: number | null; trip: string | null }

function localToday() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** 다음 여행을 'D-12' / '여행 중' 으로, 없으면 여행 수 */
function tripLabel(rows: { start_date: string | null; end_date: string | null }[]) {
  const t = localToday()
  if (rows.some((r) => r.start_date && r.start_date <= t && (r.end_date ?? r.start_date) >= t)) return '여행 중'
  const next = rows.map((r) => r.start_date).filter((s): s is string => !!s && s > t).sort()[0]
  if (next) {
    const days = Math.round((new Date(next + 'T00:00').getTime() - new Date(t + 'T00:00').getTime()) / 86400000)
    return `D-${days}`
  }
  return rows.length ? String(rows.length) : null
}

let cache: { family: string; at: number; v: RecordCounts } | null = null

/** 기록 탭 메뉴(위 탭줄·아래 펼침 메뉴)에 보이는 숫자: 기록 수, 가볼 곳 수, 다음 여행 D-day */
export function useRecordCounts(enabled = true) {
  const family = useFamily()
  const fresh = cache && cache.family === family.id ? cache.v : null
  const [v, setV] = useState<RecordCounts>(fresh ?? { entries: null, want: null, trip: null })
  useEffect(() => {
    if (!enabled) return
    if (cache && cache.family === family.id && Date.now() - cache.at < 30000) { setV(cache.v); return }
    let alive = true
    Promise.all([
      supabase.from('entries').select('id', { count: 'exact', head: true }).eq('family_id', family.id),
      supabase.from('places').select('id', { count: 'exact', head: true }).eq('family_id', family.id).eq('status', 'want'),
      supabase.from('trips').select('start_date,end_date').eq('family_id', family.id),
    ]).then(([e, p, t]) => {
      const nv = { entries: e.count ?? null, want: p.count ?? null, trip: tripLabel(t.data ?? []) }
      cache = { family: family.id, at: Date.now(), v: nv }
      if (alive) setV(nv)
    })
    return () => { alive = false }
  }, [family.id, enabled])
  return v
}
