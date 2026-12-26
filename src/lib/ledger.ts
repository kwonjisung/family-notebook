import { supabase } from './supabase'
/** 가계부 공통: 기본 항목, 파일 읽기, 규칙 분류 */
export type LedgerKind = 'expense' | 'income'
export type LedgerEntry = {
  id: string; family_id: string; date: string; kind: LedgerKind; amount: number
  category: string | null; owner: string | null; method: string | null; memo: string | null
  fixed: boolean; source: string
}
export type LedgerOption = {
  id: string; family_id: string; kind: LedgerKind | 'owner' | 'card'; name: string; budget: number | null; sort: number
  owner?: string | null; card_type?: string | null; last4?: string | null; aliases?: string[]  // 카드일 때만
}
export const CARD_TYPES = ['신용', '체크', '계좌']
/** 카드 표시 이름: "신한 딥드림 (신용 ·1234)" */
export const cardLabel = (c: LedgerOption) => `${c.name}${c.card_type || c.last4 ? ` (${[c.card_type, c.last4 && `·${c.last4}`].filter(Boolean).join(' ')})` : ''}`
/** 내역에 적힌 결제수단에 카드 주인을 붙임: "신한 딥드림 (나)". 등록된 카드가 아니거나 주인이 없으면 이름 그대로 */
export const methodLabel = (method: string, cards: LedgerOption[]) => {
  const who = cards.find((c) => c.name === method)?.owner
  return who ? `${method} (${who})` : method
}
export type LedgerMonth = {
  id: string; family_id: string; month: string; closed: boolean; rating: number | null
  good: string | null; bad: string | null; next_goal: string | null
  summary: MonthSummary | null; closed_at: string | null
}
export type MonthSummary = { income: number; expense: number; byCat: Record<string, number> }

export const DEFAULT_EXPENSE = ['식비', '외식·카페', '생활용품', '교통·차량', '주거·공과금', '통신', '보험', '의료', '교육·아이', '경조사·선물', '여가·여행', '쇼핑·의류', '기타']
export const DEFAULT_INCOME = ['급여', '부수입', '용돈·지원', '환급·이자', '기타']
export const DEFAULT_OWNERS = ['나', '와이프', '공동']
export const METHODS = ['카드', '현금', '계좌']

export const won = (n: number) => `${Math.round(n).toLocaleString('ko-KR')}원`
export const man = (n: number) => (Math.abs(n) >= 10000 ? `${(n / 10000).toFixed(Math.abs(n) >= 1000000 ? 0 : 1).replace(/\.0$/, '')}만` : Math.round(n).toLocaleString('ko-KR'))

export const monthOf = (d: string) => d.slice(0, 7)
export function shiftMonth(m: string, k: number) {
  const d = new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7) - 1 + k, 1))
  return d.toISOString().slice(0, 7)
}
export const monthEnd = (m: string) => new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 0)).toISOString().slice(0, 10)

export function summarize(rows: LedgerEntry[]): MonthSummary {
  const s: MonthSummary = { income: 0, expense: 0, byCat: {} }
  for (const r of rows) {
    if (r.kind === 'income') s.income += Number(r.amount)
    else { s.expense += Number(r.amount); const c = r.category || '기타'; s.byCat[c] = (s.byCat[c] ?? 0) + Number(r.amount) }
  }
  return s
}

/** 가맹점 이름으로 대략 분류 (AI를 못 쓸 때 대신) */
const RULES: [RegExp, string][] = [
  [/스타벅스|커피|카페|투썸|이디야|메가|빽다방|배달의민족|배민|요기요|쿠팡이츠|맥도날드|버거|치킨|피자|식당|김밥|분식|베이커리|파리바게뜨|뚜레쥬르/, '외식·카페'],
  [/이마트|홈플러스|롯데마트|코스트코|마트|트레이더스|하나로|농협|정육|청과|컬리|마켓|식자재/, '식비'],
  [/다이소|올리브영|생활|세탁|쿠팡|11번가|G마켓|옥션|네이버페이/, '생활용품'],
  [/주유|오일|칼텍스|SK에너지|S-OIL|에쓰오일|현대오일|충전|주차|톨게이트|하이패스|도로공사|택시|카카오T|버스|지하철|코레일|SRT|정비|세차|자동차/, '교통·차량'],
  [/관리비|전기|한전|가스|수도|도시가스|월세|임대/, '주거·공과금'],
  [/SKT|KT|LG유플러스|유플러스|통신|알뜰폰|인터넷/, '통신'],
  [/보험|생명|화재|손해/, '보험'],
  [/병원|의원|약국|치과|한의원|소아과|내과|안과|피부과/, '의료'],
  [/학원|유치원|어린이집|학교|교육|도서|서점|교보|키즈|장난감/, '교육·아이'],
  [/축의|부의|조의|경조|선물|꽃/, '경조사·선물'],
  [/호텔|숙박|야놀자|여기어때|에어비앤비|항공|대한항공|아시아나|여행|CGV|롯데시네마|메가박스|넷플릭스|유튜브|티빙|웨이브|디즈니/, '여가·여행'],
  [/무신사|유니클로|자라|ZARA|H&M|백화점|아울렛|의류|신발/, '쇼핑·의류'],
]
const INCOME_RULES: [RegExp, string][] = [[/급여|월급|상여|보너스/, '급여'], [/이자|환급|캐시백|환불/, '환급·이자']]

export function ruleCategory(text: string, kind: LedgerKind, allowed: string[]) {
  for (const [re, c] of kind === 'income' ? INCOME_RULES : RULES) if (re.test(text) && allowed.includes(c)) return c
  return allowed.includes('기타') ? '기타' : allowed[0] ?? null
}

// ---- 파일 읽기 ----
/** card: 파일에 찍힌 카드 표시 그대로 (예: "본인790", "신한카드(1234)") */
export type ImportRow = { date: string; kind: LedgerKind; amount: number; memo: string; method: string | null; card?: string }

const H_DATE = /(거래|이용|승인|결제|사용)?\s*(일자|일시|날짜|일)|date/i
const H_AMOUNT = /(이용|승인|결제|거래|사용)?\s*금액|amount/i
const H_OUT = /출금|지출|찾으신|withdraw/i
const H_IN = /입금|수입|맡기신|deposit/i
const H_TEXT = /가맹점|이용처|사용처|적요|내용|거래처|기재|메모|상호|description/i
const H_CANCEL = /취소|상태/
const H_CARD = /카드(번호|구분|명)?$|이용카드|사용카드|이용자|사용자|본인|가족구분|card/i

function toDate(v: unknown): string | null {
  if (v instanceof Date && !isNaN(+v)) return new Date(v.getTime() - v.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
  if (typeof v === 'number' && v > 20000 && v < 80000) return new Date(Date.UTC(1899, 11, 30) + v * 86400000).toISOString().slice(0, 10)
  const s = String(v ?? '').trim()
  let m = s.match(/(\d{4})[-./년\s]*(\d{1,2})[-./월\s]*(\d{1,2})/)
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`
  m = s.match(/^(\d{2})[-./](\d{1,2})[-./](\d{1,2})/)
  if (m) return `20${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`
  m = s.match(/^(\d{4})(\d{2})(\d{2})/)
  if (m) return `${m[1]}-${m[2]}-${m[3]}`
  return null
}
const toNum = (v: unknown) => {
  if (typeof v === 'number') return v
  const s = String(v ?? '').replace(/[,원\s₩]/g, '')
  const neg = /^\(.*\)$/.test(s) || s.startsWith('-')
  const n = Number(s.replace(/[()-]/g, ''))
  return isNaN(n) ? 0 : neg ? -n : n
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = []; let row: string[] = []; let cur = ''; let q = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (q) { if (c === '"' && text[i + 1] === '"') { cur += '"'; i++ } else if (c === '"') q = false; else cur += c }
    else if (c === '"') q = true
    else if (c === ',' || c === '\t') { row.push(cur); cur = '' }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = '' }
    else cur += c
  }
  if (cur || row.length) { row.push(cur); rows.push(row) }
  return rows
}

async function readTable(file: File): Promise<unknown[][]> {
  const name = file.name.toLowerCase()
  if (name.endsWith('.csv') || name.endsWith('.txt')) {
    const buf = await file.arrayBuffer()
    let text = new TextDecoder('utf-8').decode(buf)
    if (text.includes('�')) text = new TextDecoder('euc-kr').decode(buf)
    return parseCsv(text.replace(/^﻿/, ''))
  }
  const XLSX = await import('xlsx')
  const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true })
  const out: unknown[][] = []
  for (const sn of wb.SheetNames) out.push(...(XLSX.utils.sheet_to_json(wb.Sheets[sn], { header: 1, raw: true, defval: '' }) as unknown[][]))
  return out
}

/** 은행·카드사 엑셀/CSV에서 날짜·금액·내용 열을 찾아 읽음 */
export async function parseStatement(file: File): Promise<{ rows: ImportRow[]; skipped: number; columns: string }> {
  const table = (await readTable(file)).map((r) => r.map((c) => (c instanceof Date ? c : typeof c === 'number' ? c : String(c ?? '').trim())))
  // 머리글 줄 찾기: 날짜 + (금액|출금|입금) 이름이 있는 첫 줄
  let hi = -1
  for (let i = 0; i < Math.min(table.length, 40); i++) {
    const cells = table[i].map(String)
    if (cells.some((c) => H_DATE.test(c) && c.length < 12) && cells.some((c) => H_AMOUNT.test(c) || H_OUT.test(c) || H_IN.test(c))) { hi = i; break }
  }
  if (hi < 0) throw new Error('날짜와 금액 열을 찾지 못했어요. 첫 줄에 "날짜", "금액"(또는 출금/입금), "내용" 같은 열 이름이 있는 파일을 올려주세요.')
  const head = table[hi].map(String)
  const find = (re: RegExp, not?: RegExp) => head.findIndex((h) => re.test(h) && !(not && not.test(h)))
  const iDate = find(H_DATE)
  const iOut = find(H_OUT)
  const iIn = find(H_IN)
  const iAmt = iOut < 0 && iIn < 0 ? find(H_AMOUNT, /잔액|수수료|포인트|할인/) : -1
  const iTexts = head.map((h, i) => (H_TEXT.test(h) && !H_DATE.test(h) ? i : -1)).filter((i) => i >= 0)
  const iCancel = find(H_CANCEL)
  const iCard = head.findIndex((h, i) => H_CARD.test(h) && !iTexts.includes(i) && i !== iDate)
  const isCard = iAmt >= 0
  const rows: ImportRow[] = []; let skipped = 0
  for (const r of table.slice(hi + 1)) {
    const date = toDate(r[iDate])
    if (!date) { if (r.some((c) => String(c).trim())) skipped++; continue }
    if (iCancel >= 0 && /취소/.test(String(r[iCancel]))) { skipped++; continue }
    const memo = [...new Set(iTexts.map((i) => String(r[i] ?? '').trim()).filter(Boolean))].join(' ')
    const card = iCard >= 0 ? String(r[iCard] ?? '').trim() || undefined : undefined
    if (isCard) {
      const n = toNum(r[iAmt])
      if (!n) { skipped++; continue }
      rows.push({ date, kind: n < 0 ? 'income' : 'expense', amount: Math.abs(n), memo: n < 0 ? `${memo} (환불)` : memo, method: '카드', card })
    } else {
      const out = iOut >= 0 ? toNum(r[iOut]) : 0
      const inn = iIn >= 0 ? toNum(r[iIn]) : 0
      if (out) rows.push({ date, kind: 'expense', amount: Math.abs(out), memo, method: '계좌', card })
      else if (inn) rows.push({ date, kind: 'income', amount: Math.abs(inn), memo, method: '계좌', card })
      else skipped++
    }
  }
  const cols = [head[iDate], isCard ? head[iAmt] : [iOut >= 0 && head[iOut], iIn >= 0 && head[iIn]].filter(Boolean).join('/'), iTexts.length ? iTexts.map((i) => head[i]).join('+') : '(내용 없음)', iCard >= 0 && `카드: ${head[iCard]}`].filter(Boolean).join(' · ')
  return { rows, skipped, columns: cols }
}

/** PDF·사진(영수증, 명세서, 캡처)인지 */
export const isDocFile = (f: File) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name) || f.type.startsWith('image/') || /\.(jpe?g|png|webp|heic|heif)$/i.test(f.name)

const MAX_DOC_BYTES = 14 * 1024 * 1024 // 한 번 요청(최대 4개)당

async function toBase64(b: Blob) {
  const buf = new Uint8Array(await b.arrayBuffer())
  let bin = ''
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000))
  return btoa(bin)
}

/** 사진은 긴 변 2400px JPEG로 줄여 보냄 (글씨는 충분히 읽히고 전송은 가벼움) */
async function shrinkImage(f: File): Promise<Blob> {
  const bmp = await createImageBitmap(f, { imageOrientation: 'from-image' })
  const s = Math.min(1, 2400 / Math.max(bmp.width, bmp.height))
  const c = document.createElement('canvas')
  c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s)
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height)
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('사진 변환 실패'))), 'image/jpeg', 0.85))
}

export type DocRow = ImportRow & { category: string | null }

/** PDF·사진을 AI(Gemini, extract-ledger 함수)로 읽어 거래 목록으로 */
export async function extractStatement(files: File[], expense: string[], income: string[], cards: string[] = []): Promise<{ rows: DocRow[]; note: string }> {
  const out: { mime: string; data: string }[] = []
  let total = 0
  for (const f of files) {
    const pdf = f.type === 'application/pdf' || /\.pdf$/i.test(f.name)
    let blob: Blob
    try { blob = pdf ? f : await shrinkImage(f) } catch { throw new Error(`${f.name}: 이 사진 형식은 읽을 수 없어요. JPG나 PNG로 바꿔서 올려주세요.`) }
    total += blob.size
    if (total > MAX_DOC_BYTES) throw new Error('파일이 너무 커요 (합계 14MB까지). PDF는 필요한 페이지만 나눠서 올려주세요.')
    out.push({ mime: pdf ? 'application/pdf' : 'image/jpeg', data: await toBase64(blob) })
  }
  const { data, error } = await supabase.functions.invoke('extract-ledger', { body: { files: out, expense, income, cards, today: new Date().toISOString().slice(0, 10) } })
  if (error) {
    let msg = error.message
    try { msg = (await (error as { context?: Response }).context?.json())?.error ?? msg } catch { /* noop */ }
    throw new Error(msg)
  }
  return { rows: (data.rows ?? []) as DocRow[], note: String(data.note ?? '') }
}

/** 파일의 카드 표시를 등록된 카드와 연결: 기억해 둔 표시(aliases) → 끝자리 → 이름 순 */
export function matchCard(raw: string | undefined, cards: LedgerOption[]): LedgerOption | null {
  if (!raw) return null
  const t = raw.replace(/\s/g, '')
  const exact = cards.find((c) => (c.aliases ?? []).some((a) => a.replace(/\s/g, '') === t))
  if (exact) return exact
  const digits = t.match(/\d{3,4}(?!.*\d)/)?.[0]
  if (digits) {
    const byNo = cards.filter((c) => c.last4 && (c.last4.endsWith(digits) || digits.endsWith(c.last4)))
    if (byNo.length === 1) return byNo[0]
  }
  return cards.find((c) => t.includes(c.name.replace(/\s/g, ''))) ?? null
}
