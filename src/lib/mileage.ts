/** 차량 연간 주행거리 계산 (운행 시작일 기준 1년 단위) */
export type Vehicle = {
  id: string; family_id: string; name: string; plate: string | null
  start_date: string; start_km: number; annual_limit: number; notes: string | null
}
export type OdoLog = { id: string; vehicle_id: string; date: string; km: number; note: string | null }

const DAY = 86400000
export const dnum = (s: string) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / DAY
export const dstr = (n: number) => new Date(Math.round(n) * DAY).toISOString().slice(0, 10)
const addYears = (s: string, k: number) => dstr(Date.UTC(+s.slice(0, 4) + k, +s.slice(5, 7) - 1, +s.slice(8, 10)) / DAY)

export type Period = { index: number; start: string; end: string; days: number }

export function period(v: Vehicle, index: number): Period {
  const start = addYears(v.start_date, index)
  const next = addYears(v.start_date, index + 1)
  return { index, start, end: dstr(dnum(next) - 1), days: dnum(next) - dnum(start) }
}

export function periodIndexOf(v: Vehicle, date: string) {
  let i = 0
  while (dnum(date) >= dnum(addYears(v.start_date, i + 1))) i++
  return Math.max(0, i)
}

/** 특정 날짜의 계기판 km. 기록 사이면 직선 보간, 마지막 기록 이후면 null */
export function odometerAt(v: Vehicle, logs: OdoLog[], date: string): { km: number; estimated: boolean } | null {
  const pts = [{ date: v.start_date, km: v.start_km }, ...logs].sort((a, b) => dnum(a.date) - dnum(b.date))
  const t = dnum(date)
  const exact = [...pts].reverse().find((p) => dnum(p.date) === t)
  if (exact) return { km: exact.km, estimated: false }
  let prev = null, next = null
  for (const p of pts) { if (dnum(p.date) < t) prev = p; else if (!next) next = p }
  if (!prev) return null
  if (!next) return null
  const r = (t - dnum(prev.date)) / (dnum(next.date) - dnum(prev.date))
  return { km: Math.round(prev.km + (next.km - prev.km) * r), estimated: true }
}

export type Status = 'exceeded' | 'over' | 'tight' | 'ok'

export type Analysis = {
  p: Period; asOf: string; odo: number; finalEstimated: boolean
  cumLimit: number; used: number; elapsed: number; target: number; diff: number
  remain: number; remainDays: number; daily: number; weekly: number; monthly: number
  pace: number; projected: number; hitDate: string | null
  recentPace: number | null; safeDaily: number; status: Status; closed: boolean
}

/** 여유분: 연간 상한의 5%는 남기도록 권장 */
export const SAFE_RATIO = 0.95

/**
 * 상한은 매년 리셋되지 않고 누적됨: N년차 끝까지 상한 × N.
 * 목표 페이스 = 상한 × 운행 일수 ÷ 365. 기간 p의 마지막 기록(기간이 끝났으면 기간 끝 추정값) 기준.
 */
export function analyze(v: Vehicle, logs: OdoLog[], p: Period): Analysis | null {
  const sorted = [...logs].sort((a, b) => dnum(a.date) - dnum(b.date))
  const inP = sorted.filter((l) => l.date >= p.start && l.date <= p.end)
  const after = sorted.some((l) => l.date > p.end)
  let asOf: string, odo: number, finalEstimated = false
  if (after) {
    const e = odometerAt(v, sorted, dstr(dnum(p.end) + 1))!
    asOf = p.end; odo = e.km; finalEstimated = e.estimated
  } else if (inP.length) {
    const last = inP[inP.length - 1]; asOf = last.date; odo = last.km
  } else return null

  const annual = v.annual_limit
  const cumLimit = annual * (p.index + 1)
  const used = odo - v.start_km
  const elapsed = Math.max(1, dnum(asOf) - dnum(v.start_date) + (after ? 1 : 0))
  const target = (annual * elapsed) / 365
  const remain = cumLimit - used
  const remainDays = Math.max(0, dnum(p.end) - dnum(asOf))
  const per = Math.max(1, remainDays)
  const daily = remain / per
  const pace = used / elapsed
  const totalDays = dnum(p.end) - dnum(v.start_date) + 1
  const projected = after ? used : pace * totalDays
  const hit = pace > 0 ? dnum(v.start_date) + cumLimit / pace : null
  const prev = [...sorted].reverse().find((l) => dnum(l.date) < dnum(asOf))
  const recentPace = !after && prev ? (odo - prev.km) / Math.max(1, dnum(asOf) - dnum(prev.date)) : null
  const safeLimit = cumLimit - annual * (1 - SAFE_RATIO)
  const safeDaily = (safeLimit - used) / per
  const status: Status = used > cumLimit ? 'exceeded' : projected > cumLimit ? 'over' : projected > safeLimit ? 'tight' : 'ok'
  return {
    p, asOf, odo, finalEstimated, cumLimit,
    used, elapsed, target, diff: used - target, remain, remainDays, daily, weekly: daily * 7, monthly: daily * 30.4,
    pace, projected, hitDate: hit !== null && hit <= dnum(p.end) ? dstr(hit) : null,
    recentPace, safeDaily, status, closed: after,
  }
}

/** "2025-07-31 1,741" 같은 줄들을 읽음. 날짜는 2025.7.31, 2025/07/31도 허용 */
export function parseBulk(text: string): { date: string; km: number; note: string | null }[] {
  const out = []
  for (const line of text.split(/\n/)) {
    const m = line.match(/(\d{4})[-./](\d{1,2})[-./](\d{1,2})\D+?([\d,]+)\s*(?:km)?\s*(.*)$/i)
    if (!m) continue
    const date = `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`
    out.push({ date, km: Number(m[4].replace(/,/g, '')), note: m[5].trim() || null })
  }
  return out
}

export const n0 = (x: number) => Math.round(x).toLocaleString('ko-KR')
export const signed = (x: number) => (x > 0 ? '+' : x < 0 ? '−' : '') + Math.abs(Math.round(x)).toLocaleString('ko-KR')
