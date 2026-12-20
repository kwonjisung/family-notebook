/**
 * 우리집 › 부동산 (/realestate)
 * - 보유: 가진 집·땅. 매수가·현재 시세·대출로 순자산, 평가 차익, 월 상환액 합계
 * - 전월세 계약: 우리가 세입자(전세·월세로 사는 집) 또는 집주인(세 준 집).
 *   만기 D-N, 갱신 의사를 알릴 기간(만기 6개월~2개월 전), 전입신고·확정일자·보증보험 체크
 * 금액은 화면에서 만원 단위로 입력하고 DB에는 원 단위로 저장합니다.
 */
import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { useFamily, useRows } from '../lib/app'
import { fmt, today } from '../lib/dates'
import { Empty, Field, Modal, PageHeader, clean } from '../components/ui'
import RefImages, { RefGallery, RefThumbs, discardNew, purgeRemoved, removeImageFiles, type RefImage } from '../components/RefImages'

export type Property = {
  id: string; family_id: string; name: string; kind: string; usage: string; address: string | null
  owner_name: string | null; share: string | null; area_m2: number | null
  purchase_date: string | null; purchase_price: number | null; current_value: number | null; value_date: string | null
  loan_amount: number | null; loan_bank: string | null; loan_rate: number | null; loan_monthly: number | null; loan_end: string | null
  memo: string | null; sold: boolean; images: RefImage[] | null
}
export type Lease = {
  id: string; family_id: string; role: 'tenant' | 'landlord'; kind: string; property_id: string | null; address: string | null
  counterparty: string | null; counterparty_phone: string | null; agent: string | null
  deposit: number | null; monthly_rent: number | null; contract_date: string | null; start_date: string | null; end_date: string | null
  move_in_reported: boolean; fixed_date: string | null; insured: boolean; insurance_end: string | null
  renewal_used: boolean; ended: boolean; memo: string | null; images: RefImage[] | null; event_id: string | null
}

const KINDS = ['아파트', '빌라', '오피스텔', '주택', '토지', '상가', '기타']
const USAGES = ['거주', '임대', '비어 있음', '기타']
const LEASE_KINDS = ['전세', '반전세', '월세']

/** 원 → "3억 2,000만원" */
export function eok(n: number | null | undefined) {
  if (n == null) return '-'
  const neg = n < 0; const v = Math.round(Math.abs(n) / 10000) // 만원
  const e = Math.floor(v / 10000); const m = v % 10000
  const s = e && m ? `${e}억 ${m.toLocaleString('ko-KR')}만원` : e ? `${e}억원` : `${m.toLocaleString('ko-KR')}만원`
  return (neg ? '-' : '') + s
}
/** 원 ↔ 만원 입력칸 */
const toMan = (n: number | null) => (n == null ? '' : String(Math.round(n / 10000)))
const fromMan = (s: string) => (s.trim() === '' ? null : Math.round(Number(s.replace(/,/g, '')) * 10000))
const num = (s: string) => (s.trim() === '' ? null : Number(s))

const diffDays = (d: string) => Math.round((new Date(d + 'T00:00:00').getTime() - new Date(today() + 'T00:00:00').getTime()) / 86400000)
const addMonths = (d: string, m: number) => { const x = new Date(d + 'T00:00:00'); x.setMonth(x.getMonth() + m); return x.toISOString().slice(0, 10) }
const m2py = (m2: number) => (m2 / 3.3058).toFixed(1)

/** 만기 기준 안내: 갱신 의사 알릴 기간은 만기 6개월 전 ~ 2개월 전 (주택임대차보호법) */
function leaseTiming(l: Lease) {
  if (!l.end_date) return null
  const left = diffDays(l.end_date)
  const from = addMonths(l.end_date, -6); const to = addMonths(l.end_date, -2)
  let note = ''; let warn = false
  if (left < 0) note = '만기 지남'
  else if (diffDays(from) > 0) note = `갱신 알림 기간은 ${fmt(from)}부터`
  else if (diffDays(to) >= 0) { note = `지금 갱신·이사 의사를 알릴 기간 (${fmt(to)}까지)`; warn = true }
  else { note = '알림 기간이 지나 조건 그대로 자동 연장될 수 있어요'; warn = true }
  return { left, from, to, note, warn }
}

type PDraft = Record<string, string | boolean> & { id?: string }
type LDraft = Record<string, string | boolean> & { id?: string }

export default function RealEstate() {
  const family = useFamily()
  const [tab, setTab] = useState<'own' | 'lease'>('own')
  const props = useRows<Property>('properties', { order: 'created_at', ascending: true })
  const leases = useRows<Lease>('leases', { order: 'end_date', ascending: true })
  const [pEdit, setPEdit] = useState<PDraft | null>(null)
  const [lEdit, setLEdit] = useState<LDraft | null>(null)
  const [showEnded, setShowEnded] = useState(false)
  // 카드를 누르면 먼저 조회 화면, '편집'을 눌러야 수정
  const [view, setView] = useState<{ type: 'p' | 'l'; id: string } | null>(null)
  // 참고 이미지: 열 때 목록(before)과 지금 목록(now)
  const [imgs, setImgs] = useState<{ before: RefImage[]; now: RefImage[] }>({ before: [], now: [] })
  const startImgs = (list: RefImage[] | null | undefined) => setImgs({ before: list ?? [], now: list ?? [] })
  const closeP = () => { discardNew(imgs.before, imgs.now); setPEdit(null) }
  const closeL = () => { discardNew(imgs.before, imgs.now); setLEdit(null) }

  const owned = props.rows.filter((p) => !p.sold)
  const sold = props.rows.filter((p) => p.sold)
  const activeLeases = leases.rows.filter((l) => !l.ended)
  const endedLeases = leases.rows.filter((l) => l.ended)

  // 합계: 자산(시세 없으면 매수가) − 대출 − 우리가 받은 보증금(세 준 집) + 우리가 낸 보증금(세입자)
  const value = owned.reduce((s, p) => s + (p.current_value ?? p.purchase_price ?? 0), 0)
  const loans = owned.reduce((s, p) => s + (p.loan_amount ?? 0), 0)
  const depositIn = activeLeases.filter((l) => l.role === 'landlord').reduce((s, l) => s + (l.deposit ?? 0), 0)
  const depositOut = activeLeases.filter((l) => l.role === 'tenant').reduce((s, l) => s + (l.deposit ?? 0), 0)
  const net = value - loans - depositIn + depositOut
  const monthlyLoan = owned.reduce((s, p) => s + (p.loan_monthly ?? 0), 0)
  const rentIn = activeLeases.filter((l) => l.role === 'landlord').reduce((s, l) => s + (l.monthly_rent ?? 0), 0)
  const rentOut = activeLeases.filter((l) => l.role === 'tenant').reduce((s, l) => s + (l.monthly_rent ?? 0), 0)
  const soon = activeLeases.map((l) => ({ l, t: leaseTiming(l) })).filter((x) => x.t && x.t.left >= 0 && x.t.left <= 200)

  // ---------- 보유 저장 ----------
  const newProp = (): PDraft => ({ name: '', kind: '아파트', usage: '거주', address: '', owner_name: '', share: '', area_m2: '', purchase_date: '', purchase_price: '', current_value: '', value_date: today(), loan_amount: '', loan_bank: '', loan_rate: '', loan_monthly: '', loan_end: '', memo: '', sold: false })
  const openProp = (p: Property): PDraft => ({
    id: p.id, name: p.name, kind: p.kind, usage: p.usage, address: p.address ?? '', owner_name: p.owner_name ?? '', share: p.share ?? '',
    area_m2: p.area_m2 == null ? '' : String(p.area_m2), purchase_date: p.purchase_date ?? '', purchase_price: toMan(p.purchase_price),
    current_value: toMan(p.current_value), value_date: p.value_date ?? '', loan_amount: toMan(p.loan_amount), loan_bank: p.loan_bank ?? '',
    loan_rate: p.loan_rate == null ? '' : String(p.loan_rate), loan_monthly: toMan(p.loan_monthly), loan_end: p.loan_end ?? '', memo: p.memo ?? '', sold: p.sold,
  })
  const saveProp = async () => {
    const d = pEdit; if (!d || !String(d.name).trim()) return
    const s = (k: string) => String(d[k] ?? '')
    const row = {
      family_id: family.id, name: s('name').trim(), kind: s('kind'), usage: s('usage'), ...clean({ address: s('address'), owner_name: s('owner_name'), share: s('share'), purchase_date: s('purchase_date'), value_date: s('value_date'), loan_bank: s('loan_bank'), loan_end: s('loan_end'), memo: s('memo') }),
      area_m2: num(s('area_m2')), purchase_price: fromMan(s('purchase_price')), current_value: fromMan(s('current_value')),
      loan_amount: fromMan(s('loan_amount')), loan_rate: num(s('loan_rate')), loan_monthly: fromMan(s('loan_monthly')), sold: !!d.sold, images: imgs.now,
    }
    const { error } = d.id ? await supabase.from('properties').update(row).eq('id', d.id) : await supabase.from('properties').insert(row)
    if (error) return alert(error.message)
    purgeRemoved(imgs.before, imgs.now)
    setPEdit(null); props.reload()
  }
  const removeProp = async () => {
    if (!pEdit?.id || !confirm('이 부동산을 지울까요?')) return
    await supabase.from('properties').delete().eq('id', pEdit.id); removeImageFiles([...imgs.before, ...imgs.now.filter((n) => !imgs.before.some((b) => b.full === n.full))]); setPEdit(null); setView(null); props.reload(); leases.reload()
  }

  // ---------- 계약 저장 ----------
  const newLease = (role: 'tenant' | 'landlord' = 'tenant'): LDraft => ({ role, kind: '전세', property_id: '', address: '', counterparty: '', counterparty_phone: '', agent: '', deposit: '', monthly_rent: '', contract_date: '', start_date: today(), end_date: addMonths(today(), 24), move_in_reported: false, fixed_date: '', insured: false, insurance_end: '', renewal_used: false, ended: false, memo: '', on_calendar: true })
  const openLease = (l: Lease): LDraft => ({
    id: l.id, role: l.role, kind: l.kind, property_id: l.property_id ?? '', address: l.address ?? '', counterparty: l.counterparty ?? '', counterparty_phone: l.counterparty_phone ?? '',
    agent: l.agent ?? '', deposit: toMan(l.deposit), monthly_rent: toMan(l.monthly_rent), contract_date: l.contract_date ?? '', start_date: l.start_date ?? '', end_date: l.end_date ?? '',
    move_in_reported: l.move_in_reported, fixed_date: l.fixed_date ?? '', insured: l.insured, insurance_end: l.insurance_end ?? '', renewal_used: l.renewal_used, ended: l.ended, memo: l.memo ?? '', on_calendar: !!l.event_id, event_id: l.event_id ?? '',
  })
  const saveLease = async () => {
    const d = lEdit; if (!d) return
    const s = (k: string) => String(d[k] ?? '')
    const row = {
      family_id: family.id, role: s('role'), kind: s('kind'),
      ...clean({ property_id: s('property_id'), address: s('address'), counterparty: s('counterparty'), counterparty_phone: s('counterparty_phone'), agent: s('agent'), contract_date: s('contract_date'), start_date: s('start_date'), end_date: s('end_date'), fixed_date: s('fixed_date'), insurance_end: s('insurance_end'), memo: s('memo') }),
      deposit: fromMan(s('deposit')), monthly_rent: fromMan(s('monthly_rent')),
      move_in_reported: !!d.move_in_reported, insured: !!d.insured, renewal_used: !!d.renewal_used, ended: !!d.ended, images: imgs.now,
    }
    const res = d.id ? await supabase.from('leases').update(row).eq('id', d.id).select('id').single() : await supabase.from('leases').insert(row).select('id').single()
    if (res.error) return alert(res.error.message)
    purgeRemoved(imgs.before, imgs.now)
    // 만료일 일정: 체크돼 있고 만기일이 있고 끝난 계약이 아니면 달력에 넣고(이미 있으면 고침), 아니면 지움
    const eventId = s('event_id') || null
    const place = s('address') || props.rows.find((p) => p.id === s('property_id'))?.name || (s('role') === 'tenant' ? '사는 집' : '세 준 집')
    if (d.on_calendar && row.end_date && !row.ended) {
      const ev = { family_id: family.id, title: `${s('kind')} 만료 · ${place}`, kind: 'plan', start_date: row.end_date, end_date: null, notes: `${s('role') === 'tenant' ? '우리가 세입자' : '우리가 집주인'} · 보증금 ${eok(row.deposit)}\n갱신·이사 의사 알릴 기간: ${fmt(addMonths(row.end_date, -6))} ~ ${fmt(addMonths(row.end_date, -2))}` }
      const up = eventId ? await supabase.from('events').update(ev).eq('id', eventId).select('id') : null
      if (!up?.data?.length) {
        const ins = await supabase.from('events').insert(ev).select('id').single()
        if (ins.error) alert('일정 추가 실패: ' + ins.error.message)
        else await supabase.from('leases').update({ event_id: ins.data.id }).eq('id', res.data.id)
      }
    } else if (eventId) {
      await supabase.from('events').delete().eq('id', eventId)
      await supabase.from('leases').update({ event_id: null }).eq('id', res.data.id)
    }
    setLEdit(null); leases.reload()
  }
  const removeLease = async () => {
    if (!lEdit?.id || !confirm('이 계약을 지울까요? (달력의 만료일 일정도 함께 지워요)')) return
    if (lEdit.event_id) await supabase.from('events').delete().eq('id', String(lEdit.event_id))
    await supabase.from('leases').delete().eq('id', lEdit.id); removeImageFiles([...imgs.before, ...imgs.now.filter((n) => !imgs.before.some((b) => b.full === n.full))]); setLEdit(null); setView(null); leases.reload()
  }

  const leaseTitle = (l: Lease) => l.address || props.rows.find((p) => p.id === l.property_id)?.name || (l.role === 'tenant' ? '사는 집' : '세 준 집')

  // ---------- 카드 ----------
  const propCard = (p: Property) => {
    const v = p.current_value ?? p.purchase_price
    const gain = p.current_value != null && p.purchase_price != null ? p.current_value - p.purchase_price : null
    const myLeases = activeLeases.filter((l) => l.property_id === p.id && l.role === 'landlord')
    return (
      <button key={p.id} className="card re-card" onClick={() => setView({ type: 'p', id: p.id })}>
        <div className="re-head">
          <b>{p.name}</b>
          <span className="badge">{p.kind} · {p.sold ? '매도' : p.usage}</span>
        </div>
        {p.address && <small className="hint">{p.address}</small>}
        <div className="re-nums">
          <span><small className="hint">{p.current_value != null ? '시세' : '매수가'}</small><b>{eok(v)}</b></span>
          {gain != null && <span><small className="hint">매수 대비</small><b className={gain >= 0 ? 're-up' : 're-down'}>{gain >= 0 ? '+' : ''}{eok(gain)}</b></span>}
          {p.loan_amount ? <span><small className="hint">대출</small><b>{eok(p.loan_amount)}</b></span> : null}
        </div>
        <RefThumbs images={p.images ?? []} />
        <small className="hint">
          {[p.owner_name && `명의 ${p.owner_name}${p.share ? ` (${p.share})` : ''}`, p.area_m2 && `${p.area_m2}㎡(${m2py(p.area_m2)}평)`, p.purchase_date && `${fmt(p.purchase_date)} 매수`, p.loan_rate && `금리 ${p.loan_rate}%`, p.loan_monthly && `월 ${eok(p.loan_monthly)} 상환`, myLeases.length && `세입자 ${myLeases.length}건`].filter(Boolean).join(' · ')}
        </small>
      </button>
    )
  }

  const leaseCard = (l: Lease) => {
    const t = leaseTiming(l)
    const checks = l.role === 'tenant' ? [
      { ok: l.move_in_reported, label: '전입신고' },
      { ok: !!l.fixed_date, label: '확정일자' },
      { ok: l.insured, label: '보증보험' },
    ] : []
    return (
      <button key={l.id} className="card re-card" onClick={() => setView({ type: 'l', id: l.id })}>
        <div className="re-head">
          <b>{leaseTitle(l)}</b>
          <span className="badge">{l.role === 'tenant' ? '우리가 세입자' : '우리가 집주인'} · {l.kind}</span>
        </div>
        <div className="re-nums">
          <span><small className="hint">보증금</small><b>{eok(l.deposit)}</b></span>
          {l.monthly_rent ? <span><small className="hint">월세</small><b>{eok(l.monthly_rent)}</b></span> : null}
          {t && !l.ended && <span><small className="hint">만기</small><b className={t.warn ? 're-warn' : ''}>{t.left >= 0 ? `D-${t.left}` : `D+${-t.left}`}</b></span>}
        </div>
        <small className="hint">{[l.start_date && l.end_date && `${fmt(l.start_date)} ~ ${fmt(l.end_date)}`, l.counterparty && `${l.role === 'tenant' ? '집주인' : '세입자'} ${l.counterparty}`, l.renewal_used && '갱신청구권 사용함'].filter(Boolean).join(' · ')}</small>
        {t && !l.ended && <small className={t.warn ? 're-warn' : 'hint'}>{t.note}</small>}
        <RefThumbs images={l.images ?? []} />
        {checks.length > 0 && !l.ended && <div className="chips">{checks.map((c) => <span key={c.label} className={`chip ${c.ok ? 'tag' : 're-miss'}`}>{c.ok ? '✓' : '!'} {c.label}</span>)}</div>}
      </button>
    )
  }

  const P = pEdit; const L = lEdit
  const pset = (k: string, v: string | boolean) => setPEdit((d) => (d ? { ...d, [k]: v } : d))
  const lset = (k: string, v: string | boolean) => setLEdit((d) => (d ? { ...d, [k]: v } : d))
  const manHint = (s: string | boolean | undefined) => { const n = fromMan(String(s ?? '')); return n ? <small className="hint"> = {eok(n)}</small> : null }

  return (
    <div>
      <PageHeader title="🏢 부동산" action={<button onClick={() => { startImgs([]); if (tab === 'own') setPEdit(newProp()); else setLEdit(newLease()) }}>{tab === 'own' ? '+ 부동산' : '+ 계약'}</button>} />

      {(owned.length > 0 || activeLeases.length > 0) && (
        <div className="card">
          <div className="car-hero">
            <div><span>부동산 순자산</span><b>{eok(net)}</b></div>
          </div>
          <div className="stat-grid">
            <Stat label="보유 자산" value={eok(value)} sub={`${owned.length}곳`} />
            <Stat label="대출" value={eok(loans)} sub={monthlyLoan ? `월 ${eok(monthlyLoan)} 상환` : undefined} />
            {depositOut > 0 && <Stat label="맡긴 보증금" value={eok(depositOut)} sub="우리가 낸 전세·월세 보증금" />}
            {depositIn > 0 && <Stat label="받은 보증금" value={eok(depositIn)} sub="돌려줘야 할 돈" />}
            {(rentIn > 0 || rentOut > 0) && <Stat label="월세" value={rentIn - rentOut >= 0 ? `+${eok(rentIn - rentOut)}` : eok(rentIn - rentOut)} sub={`받는 ${eok(rentIn)} · 내는 ${eok(rentOut)}`} />}
          </div>
          {soon.length > 0 && <p className={soon.some((x) => x.t!.warn) ? 're-warn' : 'hint'} style={{ marginBottom: 0 }}>📅 {soon.map((x) => `${leaseTitle(x.l)} 만기 D-${x.t!.left}`).join(', ')}</p>}
        </div>
      )}

      <div className="tabs">
        <button className={tab === 'own' ? 'on' : ''} onClick={() => setTab('own')}>보유 부동산 {owned.length || ''}</button>
        <button className={tab === 'lease' ? 'on' : ''} onClick={() => setTab('lease')}>전세·월세 계약 {activeLeases.length || ''}</button>
      </div>

      {tab === 'own' && (
        <>
          {!owned.length && <Empty>가진 집이나 땅을 넣어 보세요. 매수가·현재 시세·대출을 적으면 순자산과 매수 대비 차익을 계산해 줘요.</Empty>}
          {owned.map(propCard)}
          {sold.length > 0 && <><h3 className="home-title">매도한 부동산</h3>{sold.map(propCard)}</>}
        </>
      )}

      {tab === 'lease' && (
        <>
          {!activeLeases.length && <Empty>전세·월세로 사는 집이나 세를 준 집의 계약을 넣어 보세요. 만기 D-day, 갱신 의사를 알릴 기간, 전입신고·확정일자·보증보험을 챙겨 드려요.</Empty>}
          {activeLeases.map(leaseCard)}
          {endedLeases.length > 0 && (
            <>
              <button className="ghost" onClick={() => setShowEnded(!showEnded)}>{showEnded ? '▾' : '▸'} 끝난 계약 {endedLeases.length}건</button>
              {showEnded && endedLeases.map(leaseCard)}
            </>
          )}
        </>
      )}

      {view && !P && !L && (() => {
        if (view.type === 'p') {
          const p = props.rows.find((x) => x.id === view.id)
          if (!p) return null
          const gain = p.current_value != null && p.purchase_price != null ? p.current_value - p.purchase_price : null
          const tenants = leases.rows.filter((l) => l.property_id === p.id && !l.ended)
          return (
            <Modal title={p.name} onClose={() => setView(null)}>
              <p className="hint" style={{ marginTop: 0 }}>{p.kind} · {p.sold ? '매도함' : p.usage}</p>
              <dl className="re-dl">
                <Info label="주소" value={p.address} />
                <Info label="명의" value={p.owner_name && `${p.owner_name}${p.share ? ` (${p.share})` : ''}`} />
                <Info label="전용면적" value={p.area_m2 && `${p.area_m2}㎡ (${m2py(p.area_m2)}평)`} />
                <Info label="매수" value={(p.purchase_date || p.purchase_price != null) && [fmt(p.purchase_date), p.purchase_price != null && eok(p.purchase_price)].filter(Boolean).join(' · ')} />
                <Info label="현재 시세" value={p.current_value != null && `${eok(p.current_value)}${p.value_date ? ` (${fmt(p.value_date)} 기준)` : ''}`} />
                <Info label="매수 대비" value={gain != null && `${gain >= 0 ? '+' : ''}${eok(gain)}`} />
                <Info label="대출" value={p.loan_amount != null && [eok(p.loan_amount), p.loan_bank, p.loan_rate != null && `금리 ${p.loan_rate}%`].filter(Boolean).join(' · ')} />
                <Info label="월 상환" value={p.loan_monthly != null && eok(p.loan_monthly)} />
                <Info label="대출 만기" value={p.loan_end && fmt(p.loan_end)} />
                <Info label="세입자 계약" value={tenants.length > 0 && tenants.map((l) => `${l.kind} ${eok(l.deposit)}${l.end_date ? ` · ${fmt(l.end_date)} 만기` : ''}`).join(', ')} />
                <Info label="메모" value={p.memo} />
              </dl>
              <RefGallery images={p.images ?? []} />
              <div className="actions"><button onClick={() => { startImgs(p.images); setPEdit(openProp(p)) }}>편집</button></div>
            </Modal>
          )
        }
        const l = leases.rows.find((x) => x.id === view.id)
        if (!l) return null
        const t = leaseTiming(l)
        return (
          <Modal title={leaseTitle(l)} onClose={() => setView(null)}>
            <p className="hint" style={{ marginTop: 0 }}>{l.role === 'tenant' ? '우리가 세입자' : '우리가 집주인'} · {l.kind}{l.ended ? ' · 끝난 계약' : ''}</p>
            <dl className="re-dl">
              <Info label="보증금" value={eok(l.deposit)} />
              <Info label="월세" value={l.monthly_rent ? eok(l.monthly_rent) : null} />
              <Info label="기간" value={(l.start_date || l.end_date) && `${fmt(l.start_date)} ~ ${fmt(l.end_date)}${t && !l.ended ? ` (${t.left >= 0 ? `D-${t.left}` : `D+${-t.left}`})` : ''}`} />
              <Info label="갱신 알림 기간" value={t && !l.ended && `${fmt(t.from)} ~ ${fmt(t.to)} · ${t.note}`} />
              <Info label="계약일" value={l.contract_date && fmt(l.contract_date)} />
              <Info label={l.role === 'tenant' ? '집주인' : '세입자'} value={[l.counterparty, l.counterparty_phone].filter(Boolean).join(' · ')} />
              <Info label="중개사무소" value={l.agent} />
              {l.role === 'tenant' && <Info label="보증금 지키기" value={[`전입신고 ${l.move_in_reported ? '✓' : '안 함'}`, `확정일자 ${l.fixed_date ? fmt(l.fixed_date) : '없음'}`, `보증보험 ${l.insured ? (l.insurance_end ? `✓ ${fmt(l.insurance_end)}까지` : '✓') : '없음'}`].join(' · ')} />}
              <Info label="갱신청구권" value={l.renewal_used ? '사용한 계약' : null} />
              <Info label="달력" value={l.event_id ? '만료일이 일정에 있어요' : null} />
              <Info label="메모" value={l.memo} />
            </dl>
            <RefGallery images={l.images ?? []} />
            <div className="actions"><button onClick={() => { startImgs(l.images); setLEdit(openLease(l)) }}>편집</button></div>
          </Modal>
        )
      })()}

      {P && (
        <Modal title={P.id ? '부동산 수정' : '새 부동산'} onClose={closeP}>
          <Field label="이름"><input value={String(P.name)} autoFocus placeholder="예: 우리집, ○○아파트 101동" onChange={(e) => pset('name', e.target.value)} /></Field>
          <Field label="종류"><div className="chips">{KINDS.map((k) => <button type="button" key={k} className={`chip ${P.kind === k ? 'on' : ''}`} onClick={() => pset('kind', k)}>{k}</button>)}</div></Field>
          <Field label="쓰임"><div className="chips">{USAGES.map((k) => <button type="button" key={k} className={`chip ${P.usage === k ? 'on' : ''}`} onClick={() => pset('usage', k)}>{k}</button>)}</div></Field>
          <Field label="주소"><input value={String(P.address)} onChange={(e) => pset('address', e.target.value)} /></Field>
          <div className="row">
            <Field label="명의"><input value={String(P.owner_name)} placeholder="예: 나, 공동" onChange={(e) => pset('owner_name', e.target.value)} /></Field>
            <Field label="지분"><input value={String(P.share)} placeholder="예: 50%" onChange={(e) => pset('share', e.target.value)} /></Field>
          </div>
          <Field label="전용면적 (㎡)"><input inputMode="decimal" value={String(P.area_m2)} onChange={(e) => pset('area_m2', e.target.value)} />{num(String(P.area_m2)) ? <small className="hint"> = {m2py(Number(P.area_m2))}평</small> : null}</Field>
          <div className="row">
            <Field label="매수일"><input type="date" value={String(P.purchase_date)} onChange={(e) => pset('purchase_date', e.target.value)} /></Field>
            <Field label="매수가 (만원)"><input inputMode="numeric" value={String(P.purchase_price)} onChange={(e) => pset('purchase_price', e.target.value)} /></Field>
          </div>
          {manHint(P.purchase_price)}
          <div className="row">
            <Field label="현재 시세 (만원)"><input inputMode="numeric" value={String(P.current_value)} onChange={(e) => pset('current_value', e.target.value)} /></Field>
            <Field label="시세 확인일"><input type="date" value={String(P.value_date)} onChange={(e) => pset('value_date', e.target.value)} /></Field>
          </div>
          {manHint(P.current_value)}
          <h4>대출</h4>
          <div className="row">
            <Field label="잔액 (만원)"><input inputMode="numeric" value={String(P.loan_amount)} onChange={(e) => pset('loan_amount', e.target.value)} /></Field>
            <Field label="은행"><input value={String(P.loan_bank)} onChange={(e) => pset('loan_bank', e.target.value)} /></Field>
          </div>
          <div className="row">
            <Field label="금리 (%)"><input inputMode="decimal" value={String(P.loan_rate)} onChange={(e) => pset('loan_rate', e.target.value)} /></Field>
            <Field label="월 상환 (만원)"><input inputMode="numeric" value={String(P.loan_monthly)} onChange={(e) => pset('loan_monthly', e.target.value)} /></Field>
          </div>
          <Field label="대출 만기"><input type="date" value={String(P.loan_end)} onChange={(e) => pset('loan_end', e.target.value)} /></Field>
          <Field label="메모"><textarea rows={3} value={String(P.memo)} placeholder="관리비, 재산세, 등기 위치 등" onChange={(e) => pset('memo', e.target.value)} /></Field>
          <RefImages familyId={family.id} value={imgs.now} onChange={(now) => setImgs((x) => ({ ...x, now }))} />
          <label className="check"><input type="checkbox" checked={!!P.sold} onChange={(e) => pset('sold', e.target.checked)} /> 매도함 (합계에서 빼기)</label>
          <div className="actions">
            {P.id && <button className="danger" onClick={removeProp}>삭제</button>}
            <button disabled={!String(P.name).trim()} onClick={saveProp}>저장</button>
          </div>
        </Modal>
      )}

      {L && (
        <Modal title={L.id ? '계약 수정' : '새 전세·월세 계약'} onClose={closeL}>
          <Field label="우리는"><div className="chips">
            <button type="button" className={`chip ${L.role === 'tenant' ? 'on' : ''}`} onClick={() => lset('role', 'tenant')}>세입자 (빌려 사는 집)</button>
            <button type="button" className={`chip ${L.role === 'landlord' ? 'on' : ''}`} onClick={() => lset('role', 'landlord')}>집주인 (세 준 집)</button>
          </div></Field>
          <Field label="종류"><div className="chips">{LEASE_KINDS.map((k) => <button type="button" key={k} className={`chip ${L.kind === k ? 'on' : ''}`} onClick={() => lset('kind', k)}>{k}</button>)}</div></Field>
          {L.role === 'landlord' && owned.length > 0 && (
            <Field label="어느 집"><select value={String(L.property_id)} onChange={(e) => lset('property_id', e.target.value)}>
              <option value="">직접 입력</option>
              {owned.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select></Field>
          )}
          <Field label="주소"><input value={String(L.address)} placeholder="예: ○○동 ○○아파트 101동 1001호" onChange={(e) => lset('address', e.target.value)} /></Field>
          <div className="row">
            <Field label="보증금 (만원)"><input inputMode="numeric" value={String(L.deposit)} onChange={(e) => lset('deposit', e.target.value)} /></Field>
            {L.kind !== '전세' && <Field label="월세 (만원)"><input inputMode="numeric" value={String(L.monthly_rent)} onChange={(e) => lset('monthly_rent', e.target.value)} /></Field>}
          </div>
          {manHint(L.deposit)}
          <div className="row">
            <Field label="시작일"><input type="date" value={String(L.start_date)} onChange={(e) => lset('start_date', e.target.value)} /></Field>
            <Field label="만기일"><input type="date" value={String(L.end_date)} onChange={(e) => lset('end_date', e.target.value)} /></Field>
          </div>
          {L.end_date && <p className="hint">갱신·이사 의사는 {fmt(addMonths(String(L.end_date), -6))} ~ {fmt(addMonths(String(L.end_date), -2))} 사이에 알리면 돼요.</p>}
          <label className="check"><input type="checkbox" checked={!!L.on_calendar} onChange={(e) => lset('on_calendar', e.target.checked)} /> 만료일을 일정(달력)에 추가</label>
          <Field label="계약일"><input type="date" value={String(L.contract_date)} onChange={(e) => lset('contract_date', e.target.value)} /></Field>
          <div className="row">
            <Field label={L.role === 'tenant' ? '집주인' : '세입자'}><input value={String(L.counterparty)} onChange={(e) => lset('counterparty', e.target.value)} /></Field>
            <Field label="연락처"><input inputMode="tel" value={String(L.counterparty_phone)} onChange={(e) => lset('counterparty_phone', e.target.value)} /></Field>
          </div>
          <Field label="중개사무소"><input value={String(L.agent)} placeholder="이름, 연락처" onChange={(e) => lset('agent', e.target.value)} /></Field>
          {L.role === 'tenant' && (
            <>
              <h4>보증금 지키기</h4>
              <label className="check"><input type="checkbox" checked={!!L.move_in_reported} onChange={(e) => lset('move_in_reported', e.target.checked)} /> 전입신고 했음</label>
              <Field label="확정일자"><input type="date" value={String(L.fixed_date)} onChange={(e) => lset('fixed_date', e.target.value)} /></Field>
              <label className="check"><input type="checkbox" checked={!!L.insured} onChange={(e) => lset('insured', e.target.checked)} /> 전세보증보험 가입</label>
              {L.insured && <Field label="보증보험 만기"><input type="date" value={String(L.insurance_end)} onChange={(e) => lset('insurance_end', e.target.value)} /></Field>}
            </>
          )}
          <label className="check"><input type="checkbox" checked={!!L.renewal_used} onChange={(e) => lset('renewal_used', e.target.checked)} /> 계약갱신청구권 사용한 계약</label>
          <Field label="메모"><textarea rows={3} value={String(L.memo)} placeholder="특약, 관리비, 수리 약속 등" onChange={(e) => lset('memo', e.target.value)} /></Field>
          <RefImages familyId={family.id} value={imgs.now} onChange={(now) => setImgs((x) => ({ ...x, now }))} />
          <label className="check"><input type="checkbox" checked={!!L.ended} onChange={(e) => lset('ended', e.target.checked)} /> 끝난 계약</label>
          <div className="actions">
            {L.id && <button className="danger" onClick={removeLease}>삭제</button>}
            <button onClick={saveLease}>저장</button>
          </div>
        </Modal>
      )}
    </div>
  )
}

/** 조회 화면 한 줄 (값이 없으면 숨김) */
function Info({ label, value }: { label: string; value: string | number | false | null | undefined | 0 }) {
  if (value === null || value === undefined || value === false || value === '' || value === 0) return null
  return <><dt>{label}</dt><dd>{value}</dd></>
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return <div className="stat"><small className="hint">{label}</small><b>{value}</b>{sub && <small className="hint">{sub}</small>}</div>
}
