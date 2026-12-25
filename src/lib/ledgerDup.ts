import type { ImportRow } from './ledger'

/** 가계부 파일 가져오기: 이미 있는 내역과 겹치는지 판단 */
export type Existing = { date: string; kind: string; amount: number; memo: string | null; method: string | null; source: string }
/**
 * saved: 이미 저장됨 / manual: 직접 적은 내역과 날짜·금액이 같음 / batch: 올린 파일 안에서 반복 → 여기까지는 자동으로 뺌
 * maybe: 날짜·금액은 같지만 가게가 달라 보임 → 넣되 표시만
 */
export type DupReason = 'saved' | 'manual' | 'batch' | 'maybe'
export const DUP_LABEL: Record<DupReason, string> = {
  saved: '이미 있음', manual: '직접 적은 내역과 날짜·금액 같음', batch: '올린 파일에서 겹침', maybe: '같은 날 같은 금액 있음, 확인해 주세요',
}
export const isDup = (d?: DupReason) => !!d && d !== 'maybe'

/** 가게 이름 표기 차이 없애기: "씨유(CU) 금정타운점" = "씨유CU금정타운점", "지에스(GS)25" = "GS25" */
export const normMemo = (s: string | null) => (s ?? '').normalize('NFKC').toLowerCase()
  .replace(/\(환불\)|주식회사|유한회사|\(주\)|\(유\)/g, '')
  .replace(/[^\p{L}\p{N}]/gu, '')
  .replace(/지에스/g, 'gs').replace(/씨유/g, 'cu').replace(/(gs|cu)\1+/g, '$1')

export function similarMemo(a: string | null, b: string | null) {
  const x = normMemo(a), y = normMemo(b)
  if (!x || !y || x.includes(y) || y.includes(x)) return true
  const pairs = (s: string) => new Set(Array.from({ length: s.length - 1 }, (_, i) => s.slice(i, i + 2)))
  const p = pairs(x), q = pairs(y)
  if (!p.size || !q.size) return false
  return (2 * [...p].filter((g) => q.has(g)).length) / (p.size + q.size) >= 0.5
}

/** 줄마다 겹침 이유를 달아 줌. cards: 등록된 카드 이름 (서로 다른 등록 카드로 쓴 건 다른 거래로 봄) */
export function markDups<T extends ImportRow & { file: number }>(rows: T[], existing: Existing[], cards: string[]): (T & { dup?: DupReason })[] {
  const keyOf = (r: { date: string; kind: string; amount: number }) => `${r.date}|${r.kind}|${Math.round(Number(r.amount))}`
  const otherCard = (a: string | null, b: string | null) => !!a && !!b && a !== b && cards.includes(a) && cards.includes(b)
  const db = new Map<string, Existing[]>()
  for (const e of existing) db.set(keyOf(e), [...(db.get(keyOf(e)) ?? []), e])
  const batch = new Map<string, T[]>()
  return rows.map((r) => {
    const key = keyOf(r)
    const had = (db.get(key) ?? []).filter((e) => !otherCard(e.method, r.method))
    const prev = (batch.get(key) ?? []).filter((p) => !otherCard(p.method, r.method))
    batch.set(key, [...(batch.get(key) ?? []), r])
    let dup: DupReason | undefined
    if (had.some((e) => similarMemo(e.memo, r.memo))) dup = 'saved'
    // 한 파일 안에서는 이름까지 같아야, 다른 파일끼리는 이름이 비슷하면 겹친 것으로 봄
    else if (prev.some((p) => (p.file === r.file ? normMemo(p.memo) === normMemo(r.memo) : similarMemo(p.memo, r.memo)))) dup = 'batch'
    else if (had.some((e) => e.source !== 'import')) dup = 'manual'
    else if (had.length || prev.some((p) => p.file !== r.file)) dup = 'maybe'
    return { ...r, dup }
  })
}
