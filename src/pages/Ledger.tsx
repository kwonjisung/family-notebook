import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useFamily } from '../lib/app'
import { today } from '../lib/dates'
import {
  DEFAULT_EXPENSE, DEFAULT_INCOME, DEFAULT_OWNERS, METHODS, CARD_TYPES, cardLabel, methodLabel, type ImportRow, type LedgerEntry, type LedgerKind,
  type LedgerMonth, type LedgerOption, type MonthSummary, man, monthEnd, matchCard, parseStatement, extractStatement, isDocFile, ruleCategory, shiftMonth, summarize, won,
} from '../lib/ledger'
import { DUP_LABEL, isDup, markDups, type DupReason, type Existing } from '../lib/ledgerDup'
import { Empty, Field, Modal, PageHeader } from '../components/ui'

type Draft = { id?: string; date: string; kind: LedgerKind; amount: string; category: string; owner: string; method: string; memo: string; fixed: boolean }

function useOptions() {
  const family = useFamily()
  const [opts, setOpts] = useState<LedgerOption[]>([])
  const load = useCallback(async () => {
    const { data } = await supabase.from('ledger_options').select('*').eq('family_id', family.id).order('sort')
    if (data && data.length) return setOpts(data as LedgerOption[])
    // 처음이면 기본 항목을 넣어 둠
    const seed = [
      ...DEFAULT_EXPENSE.map((name, i) => ({ kind: 'expense', name, sort: i })),
      ...DEFAULT_INCOME.map((name, i) => ({ kind: 'income', name, sort: i })),
      ...DEFAULT_OWNERS.map((name, i) => ({ kind: 'owner', name, sort: i })),
    ].map((o) => ({ ...o, family_id: family.id }))
    const res = await supabase.from('ledger_options').upsert(seed, { onConflict: 'family_id,kind,name', ignoreDuplicates: true }).select()
    setOpts((res.data ?? []) as LedgerOption[])
  }, [family.id])
  useEffect(() => { load() }, [load])
  const of = (k: LedgerOption['kind']) => opts.filter((o) => o.kind === k).sort((a, b) => a.sort - b.sort)
  return { opts, expense: of('expense'), income: of('income'), owners: of('owner'), cards: of('card'), reload: load }
}

async function loadMonth(familyId: string, m: string) {
  const { data, error } = await supabase.from('ledger_entries').select('*').eq('family_id', familyId)
    .gte('date', `${m}-01`).lte('date', monthEnd(m)).order('date', { ascending: false }).order('created_at', { ascending: false })
  if (error) console.error(error)
  return (data ?? []) as LedgerEntry[]
}

export default function LedgerPage() {
  const family = useFamily()
  const o = useOptions()
  const [month, setMonth] = useState(today().slice(0, 7))
  const [owner, setOwner] = useState<string>('전체')
  const [rows, setRows] = useState<LedgerEntry[]>([])
  const [prevRows, setPrevRows] = useState<LedgerEntry[]>([])
  const [months, setMonths] = useState<LedgerMonth[]>([])
  const [edit, setEdit] = useState<Draft | null>(null)
  const [importing, setImporting] = useState(false)
  const [settle, setSettle] = useState(false)
  const [setup, setSetup] = useState(false)
  const [tab, setTab] = useState<'list' | 'cal' | 'stat'>('list')
  const [kindFilter, setKindFilter] = useState<'all' | LedgerKind>('all')
  const [catFilter, setCatFilter] = useState('')
  const [dayFilter, setDayFilter] = useState('')

  const reload = useCallback(async () => {
    const [a, b, c] = await Promise.all([
      loadMonth(family.id, month), loadMonth(family.id, shiftMonth(month, -1)),
      supabase.from('ledger_months').select('*').eq('family_id', family.id).order('month', { ascending: false }),
    ])
    setRows(a); setPrevRows(b); setMonths((c.data ?? []) as LedgerMonth[])
  }, [family.id, month])
  useEffect(() => { reload() }, [reload])

  const rec = months.find((x) => x.month === month) ?? null
  const closed = !!rec?.closed
  const filt = (r: LedgerEntry[]) => (owner === '전체' ? r : r.filter((x) => (x.owner ?? '공동') === owner))
  const view = filt(rows)
  const s = summarize(view)
  const ps = summarize(filt(prevRows))
  const budgets = Object.fromEntries(o.expense.map((e) => [e.name, e.budget ?? 0]))
  const cardRows = Object.entries(view.filter((r) => r.kind === 'expense').reduce<Record<string, number>>((m, r) => {
    const k = r.method || '미지정'; m[k] = (m[k] ?? 0) + r.amount; return m
  }, {})).sort((a, b) => b[1] - a[1])
  const budgetTotal = o.expense.reduce((t, e) => t + (e.budget ?? 0), 0)

  const newDraft = (kind: LedgerKind): Draft => ({
    date: month === today().slice(0, 7) ? today() : `${month}-01`, kind, amount: '',
    category: kind === 'expense' ? o.expense[0]?.name ?? '' : o.income[0]?.name ?? '',
    owner: owner !== '전체' ? owner : o.owners[0]?.name ?? '', method: kind === 'expense' ? defaultCard(owner !== '전체' ? owner : o.owners[0]?.name ?? '') : '계좌', memo: '', fixed: false,
  })
  /** 그 사람의 첫 신용·체크카드, 없으면 '카드' */
  function defaultCard(who: string) {
    return (o.cards.find((c) => c.owner === who && c.card_type !== '계좌') ?? o.cards.find((c) => c.card_type !== '계좌'))?.name ?? '카드'
  }
  const methodNames = [...o.cards.map((c) => c.name), ...METHODS.filter((m) => !o.cards.some((c) => c.name === m))]

  const save = async () => {
    if (!edit) return
    const amount = Number(edit.amount.replace(/[^\d]/g, ''))
    if (!amount) return alert('금액을 넣어주세요.')
    const { id, ...d } = edit
    const row = { ...d, amount, memo: d.memo || null, method: d.method || null, family_id: family.id }
    const { error } = id ? await supabase.from('ledger_entries').update(row).eq('id', id) : await supabase.from('ledger_entries').insert(row)
    if (error) return alert(error.message)
    setEdit(null); reload()
  }
  const remove = async (id: string) => {
    if (!confirm('이 내역을 지울까요?')) return
    await supabase.from('ledger_entries').delete().eq('id', id); setEdit(null); reload()
  }
  const copyFixed = async () => {
    const fixed = prevRows.filter((r) => r.fixed)
    const have = new Set(rows.filter((r) => r.fixed).map((r) => `${r.kind}|${r.category}|${r.memo}`))
    const add = fixed.filter((r) => !have.has(`${r.kind}|${r.category}|${r.memo}`))
    if (!add.length) return alert('지난달 고정 내역이 없거나 이미 넣었어요.')
    if (!confirm(`지난달 고정 내역 ${add.length}건을 이번 달에 넣을까요?`)) return
    const last = monthEnd(month)
    await supabase.from('ledger_entries').insert(add.map((r) => {
      const day = `${month}-${r.date.slice(8)}`
      return { family_id: family.id, date: day > last ? last : day, kind: r.kind, amount: r.amount, category: r.category, owner: r.owner, method: r.method, memo: r.memo, fixed: true }
    }))
    reload()
  }
  const reopen = async () => {
    if (!rec || !confirm(`${label(month)} 정산을 다시 열까요? 내역을 고칠 수 있게 돼요.`)) return
    await supabase.from('ledger_months').update({ closed: false }).eq('id', rec.id); reload()
  }

  const catRows = Object.entries(s.byCat).sort((a, b) => b[1] - a[1])
  const maxCat = Math.max(1, ...catRows.map(([c, v]) => Math.max(v, budgets[c] || 0)))
  const isPast = month < today().slice(0, 7)
  const isNow = month === today().slice(0, 7)
  const daysInMonth = Number(monthEnd(month).slice(8))
  const dayNo = isNow ? Number(today().slice(8)) : isPast ? daysInMonth : 0
  const daysLeft = isNow ? daysInMonth - dayNo + 1 : 0
  const fixedExp = view.filter((r) => r.kind === 'expense' && r.fixed).reduce((t, r) => t + Number(r.amount), 0)
  const net = s.income - s.expense
  const saveRate = s.income > 0 ? Math.round((net / s.income) * 100) : null
  const showBudget = budgetTotal > 0 && owner === '전체'
  const budgetLeft = budgetTotal - s.expense
  const dayTotals: Record<string, { exp: number; inc: number }> = {}
  for (const r of view) { const x = (dayTotals[r.date] ??= { exp: 0, inc: 0 }); if (r.kind === 'income') x.inc += Number(r.amount); else x.exp += Number(r.amount) }
  const ownerRows = owner === '전체'
    ? Object.entries(view.filter((r) => r.kind === 'expense').reduce<Record<string, number>>((m, r) => { const k = r.owner || '공동'; m[k] = (m[k] ?? 0) + Number(r.amount); return m }, {})).sort((a, b) => b[1] - a[1])
    : []
  const dayF = dayFilter.startsWith(month) ? dayFilter : ''
  const listed = view.filter((r) => (kindFilter === 'all' || r.kind === kindFilter) && (!dayF || r.date === dayF) && (!catFilter || r.category === catFilter))
  const listedSum = summarize(listed)
  const openEdit = (r: LedgerEntry) => !closed && setEdit({ id: r.id, date: r.date, kind: r.kind, amount: String(r.amount), category: r.category ?? '', owner: r.owner ?? '', method: r.method ?? '', memo: r.memo ?? '', fixed: r.fixed })

  return (
    <div className="ledger">
      <PageHeader title="💰 가계부" action={<button className="ghost" onClick={() => setSetup(true)}>항목·사람·카드</button>} />
      <div className="month-nav">
        <button className="ghost" aria-label="이전 달" onClick={() => setMonth(shiftMonth(month, -1))}>‹</button>
        <b>{label(month)}</b>
        <button className="ghost" aria-label="다음 달" onClick={() => setMonth(shiftMonth(month, 1))}>›</button>
        {closed && <span className="badge">정산 완료 {rec?.rating ? '★'.repeat(rec.rating) : ''}</span>}
      </div>
      <div className="seg owners">
        {['전체', ...o.owners.map((x) => x.name)].map((n) => (
          <button key={n} className={owner === n ? 'on' : ''} onClick={() => setOwner(n)}>{n}</button>
        ))}
      </div>

      <div className="card lg-sum">
        <div className="lg-sum-main">
          <div><small className="hint">수입</small><b className="num inc">{won(s.income)}</b></div>
          <div><small className="hint">지출</small><b className="num">{won(s.expense)}</b></div>
          <div><small className="hint">잔액</small><b className={`num${net < 0 ? ' neg' : ''}`}>{won(net)}</b></div>
        </div>
        <div className="lg-sum-sub">
          <span>고정지출 <b className="num">{man(fixedExp)}</b></span>
          <span>변동지출 <b className="num">{man(s.expense - fixedExp)}</b></span>
          {saveRate !== null && <span>저축률 <b className={`num${saveRate < 0 ? ' neg' : ''}`}>{saveRate}%</b></span>}
          {dayNo > 0 && <span>하루 평균 <b className="num">{man(s.expense / dayNo)}</b></span>}
        </div>
        {showBudget && (
          <div className="lg-budget">
            <div className="lg-budget-head">
              <span>예산 {man(budgetTotal)} 중 <b>{Math.round((s.expense / budgetTotal) * 100)}%</b></span>
              <span className={budgetLeft < 0 ? 'neg' : ''}>{budgetLeft >= 0 ? `남은 예산 ${man(budgetLeft)}` : `${man(-budgetLeft)} 초과`}</span>
            </div>
            <div className="cat-track">
              <div className={`cat-fill${budgetLeft < 0 ? ' over' : ''}`} style={{ width: `${Math.min(100, (s.expense / budgetTotal) * 100)}%` }} />
              {isNow && <div className="cat-budget" style={{ left: `${(dayNo / daysInMonth) * 100}%` }} title="오늘" />}
            </div>
            {isNow && budgetLeft > 0 && <small className="hint">남은 {daysLeft}일 동안 하루 {man(budgetLeft / daysLeft)}원씩 쓸 수 있어요</small>}
          </div>
        )}
        {(ps.expense > 0 || ps.income > 0) && (
          <small className="hint">지난달보다 지출 {delta(s.expense - ps.expense)}{isPast || closed ? '' : ' (이번 달 진행 중)'}</small>
        )}
      </div>

      {!closed && (
        <div className="toolbar">
          <button onClick={() => setEdit(newDraft('expense'))}>+ 지출</button>
          <button className="secondary" onClick={() => setEdit(newDraft('income'))}>+ 수입</button>
          <button className="secondary" onClick={() => setImporting(true)}>파일 가져오기</button>
          {prevRows.some((r) => r.fixed) && <button className="ghost" onClick={copyFixed}>고정 내역 넣기</button>}
        </div>
      )}

      <div className="seg wide">
        {([['list', '내역'], ['cal', '달력'], ['stat', '분석·정산']] as const).map(([k, t]) => (
          <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{t}</button>
        ))}
      </div>

      {tab === 'list' && (
        <div className="card">
          <div className="lg-filter">
            <div className="seg">
              {([['all', '전체'], ['expense', '지출'], ['income', '수입']] as const).map(([k, t]) => (
                <button key={k} className={kindFilter === k ? 'on' : ''} onClick={() => setKindFilter(k)}>{t}</button>
              ))}
            </div>
            <select value={catFilter} onChange={(e) => setCatFilter(e.target.value)} aria-label="항목">
              <option value="">모든 항목</option>
              {[...o.expense, ...o.income].map((c) => c.name).filter((n, i, a) => a.indexOf(n) === i).map((n) => <option key={n}>{n}</option>)}
            </select>
          </div>
          {dayF && <button className="chip on lg-daychip" onClick={() => setDayFilter('')}>{dayLabel(dayF)}만 보기 ✕</button>}
          {!listed.length && <Empty>{view.length ? '조건에 맞는 내역이 없어요.' : `${label(month)} 내역이 없어요. 직접 넣거나 카드·은행 파일을 가져오세요.`}</Empty>}
          {listed.length > 0 && (
            <div className="lg-book">
              <div className="lg-row lg-headrow"><span>날짜</span><span>내용</span><span className="r">금액</span></div>
              {listed.map((r, i) => {
                const first = i === 0 || listed[i - 1].date !== r.date
                const dt = dayTotals[r.date]
                const dow = new Date(r.date).getDay()
                return (
                  <div key={r.id} className={`lg-row${first ? ' first' : ''}${closed ? '' : ' tap'}`} onClick={() => openEdit(r)}>
                    <span className="lg-date">
                      {first && <>
                        <b className={dow === 0 ? 'sun' : dow === 6 ? 'sat' : ''}>{Number(r.date.slice(8))}<small>{'일월화수목금토'[dow]}</small></b>
                        {dt.exp > 0 && <small className="num">−{man(dt.exp)}</small>}
                      </>}
                    </span>
                    <span className="lg-what">
                      <b>{r.memo || r.category}</b>
                      <small className="hint">{[r.category, r.owner, r.method && methodLabel(r.method, o.cards), r.fixed ? '고정' : ''].filter(Boolean).join(' · ')}</small>
                    </span>
                    <span className={`num r lg-amt${r.kind === 'income' ? ' inc' : ''}`}>{r.kind === 'income' ? '+' : ''}{Number(r.amount).toLocaleString('ko-KR')}</span>
                  </div>
                )
              })}
              <div className="lg-row lg-foot">
                <span></span>
                <span>합계 {listed.length}건</span>
                <span className="r num">
                  {listedSum.income > 0 && <small className="inc">+{listedSum.income.toLocaleString('ko-KR')}</small>}
                  {listedSum.expense > 0 && <b>{listedSum.expense.toLocaleString('ko-KR')}</b>}
                </span>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'cal' && (
        <div className="card">
          <div className="lg-cal">
            {'일월화수목금토'.split('').map((w) => <span key={w} className="lg-cal-w">{w}</span>)}
            {Array.from({ length: new Date(`${month}-01T00:00`).getDay() }, (_, i) => <span key={`b${i}`} />)}
            {Array.from({ length: daysInMonth }, (_, i) => {
              const d = `${month}-${String(i + 1).padStart(2, '0')}`
              const t = dayTotals[d]
              return (
                <button key={d} type="button" className={`lg-cal-d${d === today() ? ' today' : ''}${t ? '' : ' blank'}`} disabled={!t}
                  onClick={() => { setDayFilter(d); setTab('list') }}>
                  <span>{i + 1}</span>
                  {t?.inc ? <small className="inc">+{man(t.inc)}</small> : null}
                  {t?.exp ? <small>{man(t.exp)}</small> : null}
                </button>
              )
            })}
          </div>
          <p className="hint lg-cal-note">숫자는 그날 쓴 돈이에요. 날짜를 누르면 그날 내역을 봐요.</p>
        </div>
      )}

      {tab === 'stat' && <>
        {catRows.length > 0 && (
          <div className="card">
            <h3 className="home-title">항목별 지출</h3>
            <div className="cat-bars">
              {catRows.map(([c, v]) => {
                const b = owner === '전체' ? budgets[c] || 0 : 0
                const prev = ps.byCat[c] ?? 0
                return (
                  <div key={c} className="cat-row">
                    <div className="cat-label"><span>{c} <small className="hint">{Math.round((v / s.expense) * 100)}%</small></span><span className="num">{won(v)}{b > 0 && <small className={v > b ? 'neg' : 'hint'}> / {man(b)}</small>}</span></div>
                    <div className="cat-track">
                      <div className={`cat-fill${b > 0 && v > b ? ' over' : ''}`} style={{ width: `${(v / maxCat) * 100}%` }} />
                      {b > 0 && <div className="cat-budget" style={{ left: `${(b / maxCat) * 100}%` }} title="예산" />}
                    </div>
                    {prev > 0 && <small className="hint">지난달 {man(prev)} · {delta(v - prev)}</small>}
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {(cardRows.length > 1 || ownerRows.length > 1) && (
          <div className="card lg-split">
            {ownerRows.length > 1 && <div>
              <h3 className="home-title">사람별 지출</h3>
              <ul className="list card-sum">{ownerRows.map(([m, v]) => <li key={m}><span>{m}</span><span className="num">{won(v)}</span></li>)}</ul>
            </div>}
            {cardRows.length > 1 && <div>
              <h3 className="home-title">결제수단별 지출</h3>
              <ul className="list card-sum">{cardRows.map(([m, v]) => <li key={m}><span>💳 {methodLabel(m, o.cards)}</span><span className="num">{won(v)}</span></li>)}</ul>
            </div>}
          </div>
        )}

        <div className="card settle-card">
          {closed && rec ? (
            <>
              <h3 className="home-title">{label(month)} 정산 {rec.rating ? '★'.repeat(rec.rating) + '☆'.repeat(5 - rec.rating) : ''}</h3>
              {rec.good && <p><b>잘한 점</b> {rec.good}</p>}
              {rec.bad && <p><b>아쉬운 점</b> {rec.bad}</p>}
              {rec.next_goal && <p><b>다음 달 목표</b> {rec.next_goal}</p>}
              <div className="toolbar"><button className="secondary" onClick={() => setSettle(true)}>정산 고치기</button><button className="ghost" onClick={reopen}>다시 열기</button></div>
            </>
          ) : (
            <>
              <h3 className="home-title">{label(month)} 정산</h3>
              <p className="hint">달이 끝나면 지난달과 비교해 보고, 잘한 점·아쉬운 점·다음 달 목표를 적어 마감해요. 마감한 달은 실수로 고쳐지지 않게 잠겨요.</p>
              <button onClick={() => setSettle(true)}>{label(month)} 정산하기</button>
            </>
          )}
        </div>

        <MonthHistory months={months} onPick={setMonth} />
      </>}

      {edit && (
        <Modal title={`${edit.id ? '내역 고치기' : edit.kind === 'expense' ? '지출' : '수입'}`} onClose={() => setEdit(null)}>
          <div className="seg kind">
            <button className={edit.kind === 'expense' ? 'on' : ''} onClick={() => setEdit({ ...edit, kind: 'expense', category: o.expense[0]?.name ?? '' })}>지출</button>
            <button className={edit.kind === 'income' ? 'on' : ''} onClick={() => setEdit({ ...edit, kind: 'income', category: o.income[0]?.name ?? '' })}>수입</button>
          </div>
          <Field label="금액 (원)"><input inputMode="numeric" autoFocus value={edit.amount ? Number(edit.amount.replace(/[^\d]/g, '')).toLocaleString('ko-KR') : ''} onChange={(e) => setEdit({ ...edit, amount: e.target.value })} /></Field>
          <Field label="항목">
            <div className="chips">
              {(edit.kind === 'expense' ? o.expense : o.income).map((c) => (
                <button key={c.id} type="button" className={edit.category === c.name ? 'chip on' : 'chip'} onClick={() => setEdit({ ...edit, category: c.name })}>{c.name}</button>
              ))}
            </div>
          </Field>
          <Field label="내용"><input value={edit.memo} onChange={(e) => setEdit({ ...edit, memo: e.target.value })} placeholder="예: 이마트 장보기" /></Field>
          <div className="row">
            <Field label="날짜"><input type="date" value={edit.date} onChange={(e) => setEdit({ ...edit, date: e.target.value })} /></Field>
            <Field label="누구"><select value={edit.owner} onChange={(e) => setEdit({ ...edit, owner: e.target.value })}>{o.owners.map((x) => <option key={x.id}>{x.name}</option>)}</select></Field>
          </div>
          <div className="row">
            <Field label="결제수단"><select value={edit.method} onChange={(e) => setEdit({ ...edit, method: e.target.value })}><option value="">-</option>{[...methodNames, ...(edit.method && !methodNames.includes(edit.method) ? [edit.method] : [])].map((m) => <option key={m} value={m}>{methodLabel(m, o.cards)}</option>)}</select></Field>
            <label className="check"><input type="checkbox" checked={edit.fixed} onChange={(e) => setEdit({ ...edit, fixed: e.target.checked })} /> 매달 고정</label>
          </div>
          <div className="row">
            <button onClick={save}>저장</button>
            {edit.id && <button className="danger" onClick={() => remove(edit.id!)}>삭제</button>}
          </div>
        </Modal>
      )}

      {importing && <ImportModal owners={o.owners.map((x) => x.name)} expense={o.expense.map((x) => x.name)} income={o.income.map((x) => x.name)} cards={o.cards} onCardsChanged={o.reload} defaultOwner={owner !== '전체' ? owner : o.owners[0]?.name ?? ''} onClose={() => setImporting(false)} onDone={(m) => { setImporting(false); if (m) setMonth(m); reload() }} />}
      {settle && <SettleModal month={month} rec={rec} cur={summarize(rows)} prev={summarize(prevRows)} budgets={budgets} onClose={() => setSettle(false)} onDone={() => { setSettle(false); reload() }} />}
      {setup && <OptionsModal opts={o.opts} onClose={() => { setSetup(false); o.reload() }} />}
    </div>
  )
}

const label = (m: string) => `${m.slice(0, 4)}년 ${Number(m.slice(5, 7))}월`
const dayLabel = (d: string) => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8))}일`
const delta = (d: number) => (d === 0 ? '같음' : d > 0 ? `${man(d)}원 늘었어요` : `${man(-d)}원 줄었어요`)

function MonthHistory({ months, onPick }: { months: LedgerMonth[]; onPick: (m: string) => void }) {
  const done = months.filter((m) => m.summary).slice(0, 12)
  if (!done.length) return null
  const max = Math.max(1, ...done.map((m) => Math.max(m.summary!.income, m.summary!.expense)))
  return (
    <div className="card">
      <h3 className="home-title">월별 흐름</h3>
      <div className="chart-legend"><span><i className="sw actual" />수입</span><span><i className="sw exp" />지출</span></div>
      <ul className="list month-hist">
        {done.map((m) => (
          <li key={m.id} onClick={() => onPick(m.month)}>
            <span className="mh-label">{m.month.slice(2).replace('-', '.')}</span>
            <span className="mh-bars">
              <i className="mh-inc" style={{ width: `${(m.summary!.income / max) * 100}%` }} />
              <i className="mh-exp" style={{ width: `${(m.summary!.expense / max) * 100}%` }} />
            </span>
            <span className="num mh-net">{m.summary!.income - m.summary!.expense >= 0 ? '+' : '−'}{man(Math.abs(m.summary!.income - m.summary!.expense))}</span>
            <span className="hint">{m.rating ? '★'.repeat(m.rating) : ''}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function SettleModal({ month, rec, cur, prev, budgets, onClose, onDone }: {
  month: string; rec: LedgerMonth | null; cur: MonthSummary; prev: MonthSummary; budgets: Record<string, number>; onClose: () => void; onDone: () => void
}) {
  const family = useFamily()
  const [rating, setRating] = useState(rec?.rating ?? 0)
  const [good, setGood] = useState(rec?.good ?? '')
  const [bad, setBad] = useState(rec?.bad ?? '')
  const [goal, setGoal] = useState(rec?.next_goal ?? '')
  const cats = [...new Set([...Object.keys(cur.byCat), ...Object.keys(prev.byCat)])]
    .map((c) => ({ c, v: cur.byCat[c] ?? 0, p: prev.byCat[c] ?? 0, b: budgets[c] ?? 0 }))
    .sort((a, b) => Math.abs(b.v - b.p) - Math.abs(a.v - a.p))
  const overs = cats.filter((x) => x.b > 0 && x.v > x.b)
  const save = async () => {
    const row = { family_id: family.id, month, closed: true, rating: rating || null, good: good || null, bad: bad || null, next_goal: goal || null, summary: cur, closed_at: new Date().toISOString() }
    const { error } = await supabase.from('ledger_months').upsert(row, { onConflict: 'family_id,month' })
    if (error) return alert(error.message)
    onDone()
  }
  return (
    <Modal title={`${label(month)} 정산`} onClose={onClose}>
      <table className="log-table settle-table">
        <thead><tr><th></th><th>이번 달</th><th>지난달</th><th>차이</th></tr></thead>
        <tbody>
          <tr><td>수입</td><td>{man(cur.income)}</td><td>{man(prev.income)}</td><td>{sign(cur.income - prev.income)}</td></tr>
          <tr><td>지출</td><td>{man(cur.expense)}</td><td>{man(prev.expense)}</td><td className={cur.expense > prev.expense ? 'neg' : 'pos'}>{sign(cur.expense - prev.expense)}</td></tr>
          <tr><td><b>남은 돈</b></td><td><b>{man(cur.income - cur.expense)}</b></td><td>{man(prev.income - prev.expense)}</td><td>{sign(cur.income - cur.expense - (prev.income - prev.expense))}</td></tr>
        </tbody>
      </table>
      {cats.length > 0 && (
        <>
          <p className="hint" style={{ marginBottom: 4 }}>항목별 변화 (많이 바뀐 순)</p>
          <table className="log-table settle-table">
            <tbody>
              {cats.slice(0, 8).map((x) => (
                <tr key={x.c}><td>{x.c}{x.b > 0 && x.v > x.b && <small className="neg"> 예산 초과</small>}</td><td>{man(x.v)}</td><td>{man(x.p)}</td><td className={x.v > x.p ? 'neg' : 'pos'}>{sign(x.v - x.p)}</td></tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      {overs.length > 0 && <p className="hint">예산을 넘은 항목: {overs.map((x) => x.c).join(', ')}</p>}
      <Field label="이번 달 평가">
        <div className="stars">
          {[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" aria-label={`${n}점`} className={n <= rating ? 'star on' : 'star'} onClick={() => setRating(n)}>★</button>)}
        </div>
      </Field>
      <Field label="잘한 점"><textarea rows={2} value={good} onChange={(e) => setGood(e.target.value)} /></Field>
      <Field label="아쉬운 점"><textarea rows={2} value={bad} onChange={(e) => setBad(e.target.value)} /></Field>
      <Field label="다음 달 목표"><textarea rows={2} value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="예: 외식 30만원 이하" /></Field>
      <button onClick={save}>정산 마감</button>
    </Modal>
  )
}
const sign = (d: number) => (d === 0 ? '0' : `${d > 0 ? '+' : '−'}${man(Math.abs(d))}`)

type CardAsk = { raw: string; n: number; pick: string; name: string; type: string; owner: string }
const NEW_CARD = '__new__'
type RowDraft = ImportRow & { file: number; category: string; keep: boolean; dup?: DupReason; rowOwner?: string }

/** 겹침 표시를 다시 계산. 새로 겹치게 된 줄은 빼고 풀린 줄은 다시 넣음 (직접 바꾼 체크는 그대로) */
const remark = (list: RowDraft[], existing: Existing[], cards: LedgerOption[]): RowDraft[] =>
  markDups(list, existing, cards.map((c) => c.name)).map((r, i) => (isDup(r.dup) === isDup(list[i].dup) ? r : { ...r, keep: !isDup(r.dup) }))

/** 기간 안의 저장된 내역 전부 (한 번에 1000건까지만 와서 나눠 읽음). 못 읽으면 중복을 알 수 없으니 멈춤 */
async function loadExisting(familyId: string, dates: string[]): Promise<Existing[]> {
  const sorted = [...dates].sort(), out: Existing[] = []
  for (;;) {
    const { data, error } = await supabase.from('ledger_entries').select('date,kind,amount,memo,method,source').eq('family_id', familyId)
      .gte('date', sorted[0]).lte('date', sorted[sorted.length - 1]).order('id').range(out.length, out.length + 999)
    if (error) throw new Error(`이미 있는 내역을 확인하지 못했어요. 잠시 후 다시 해주세요. (${error.message})`)
    out.push(...(data as Existing[]))
    if (data.length < 1000) return out
  }
}

function ImportModal({ owners, expense, income, cards, defaultOwner, onCardsChanged, onClose, onDone }: {
  owners: string[]; expense: string[]; income: string[]; cards: LedgerOption[]; defaultOwner: string
  onCardsChanged: () => void; onClose: () => void; onDone: (month?: string) => void
}) {
  const family = useFamily()
  const [owner, setOwner] = useState(defaultOwner)
  const [rows, setRows] = useState<RowDraft[] | null>(null)
  const [asks, setAsks] = useState<CardAsk[]>([])
  const [knownCards, setKnownCards] = useState(cards)
  const [existing, setExisting] = useState<Existing[]>([])
  const [saving, setSaving] = useState(false)

  /** 카드 표시를 등록된 카드 이름·주인으로 바꿔 줌 */
  const applyCards = <T extends ImportRow & { rowOwner?: string }>(list: T[], cs: LedgerOption[]): T[] => list.map((r) => {
    const c = matchCard(r.card, cs)
    return c ? { ...r, method: c.name, rowOwner: c.owner || undefined } : r
  })

  /** 처음 보는 카드 표시 → 어떤 카드인지 답을 저장(기억)하고 내역에 반영 */
  const saveAsks = async () => {
    let cs = [...knownCards]
    for (const a of asks) {
      if (a.pick === NEW_CARD) {
        if (!a.name.trim()) return alert(`"${a.raw}" 카드 이름을 적어주세요.`)
        const last4 = a.raw.match(/\d{3,4}(?!.*\d)/)?.[0] ?? null
        const { data, error } = await supabase.from('ledger_options').insert({
          family_id: family.id, kind: 'card', name: a.name.trim(), card_type: a.type, owner: a.owner || null, last4, aliases: [a.raw], sort: cs.length,
        }).select().single()
        if (error) return alert(error.message.includes('duplicate') ? `"${a.name}" 카드가 이미 있어요. 목록에서 고르세요.` : error.message)
        cs.push(data as LedgerOption)
      } else if (a.pick) {
        const c = cs.find((x) => x.id === a.pick)!
        const aliases = [...new Set([...(c.aliases ?? []), a.raw])]
        await supabase.from('ledger_options').update({ aliases }).eq('id', c.id)
        cs = cs.map((x) => (x.id === c.id ? { ...x, aliases } : x))
      }
    }
    setKnownCards(cs); setAsks([]); onCardsChanged()
    setRows((rs) => rs && remark(applyCards(rs, cs), existing, cs))
  }
  const [info, setInfo] = useState('')
  const [busy, setBusy] = useState('')

  type Pick = { key: string; file: File; ai: boolean; state: 'wait' | 'run' | 'ok' | 'err'; count?: number; msg?: string }
  const [picks, setPicks] = useState<Pick[]>([])
  const [running, setRunning] = useState(false)
  const [sec, setSec] = useState(0)
  const [stage, setStage] = useState('')
  useEffect(() => {
    if (!running) return
    const t0 = Date.now(); setSec(0)
    const id = setInterval(() => setSec(Math.floor((Date.now() - t0) / 1000)), 1000)
    return () => clearInterval(id)
  }, [running])

  /** 파일 고르기: 바로 읽지 않고 목록에만 담음 */
  const addFiles = (fl: FileList | null) => {
    const add = [...(fl ?? [])].map((f) => ({ key: crypto.randomUUID(), file: f, ai: isDocFile(f), state: 'wait' as const }))
    setPicks((p) => [...p, ...add].slice(0, 20)); setRows(null); setInfo(''); setBusy('')
  }
  const upd = (key: string, p: Partial<Pick>) => setPicks((ps) => ps.map((x) => (x.key === key ? { ...x, ...p } : x)))

  /** 분석 시작: 파일마다 따로 읽어서 진행 상황이 하나씩 보이게 (AI 파일은 2개씩 동시에) */
  const run = async () => {
    if (!picks.length || running) return
    setRunning(true); setRows(null); setInfo(''); setBusy('')
    const got = new Map<string, { rows: ImportRow[]; cats: (string | null)[] }>()
    let skipped = 0
    const work = picks.map((p) => async () => {
      upd(p.key, { state: 'run', msg: undefined })
      try {
        if (p.ai) {
          const r = await extractStatement([p.file], expense, income, knownCards.map((c) => c.name))
          got.set(p.key, { rows: r.rows.map(({ category: _c, ...x }) => x), cats: r.rows.map((x) => x.category) })
          upd(p.key, { state: 'ok', count: r.rows.length, msg: !r.rows.length ? r.note || '거래 없음' : undefined })
        } else {
          const r = await parseStatement(p.file)
          skipped += r.skipped
          got.set(p.key, { rows: r.rows, cats: r.rows.map(() => null) })
          upd(p.key, { state: 'ok', count: r.rows.length })
        }
      } catch (e) {
        upd(p.key, { state: 'err', msg: e instanceof Error ? e.message : String(e) })
      }
    })
    setStage('파일 읽는 중')
    const queue = [...work]
    await Promise.all([0, 1].map(async () => { while (queue.length) await queue.shift()!() }))

    try {
      const parsed: (ImportRow & { file: number })[] = [], aiCats: (string | null)[] = []
      for (const [file, p] of picks.entries()) { const g = got.get(p.key); if (g) { parsed.push(...g.rows.map((x) => ({ ...x, file }))); aiCats.push(...g.cats) } }
      if (!parsed.length) throw new Error('읽을 수 있는 거래가 없어요.')
      setStage('이미 있는 내역 확인')
      const order = parsed.map((_, i) => i).sort((x, y) => parsed[x].date.localeCompare(parsed[y].date))
      const sortedRows = order.map((i) => parsed[i]), sortedCats = order.map((i) => aiCats[i])
      const have = await loadExisting(family.id, sortedRows.map((r) => r.date))
      setExisting(have)
      let list: RowDraft[] = sortedRows.map((r, i) => {
        const cats = r.kind === 'expense' ? expense : income
        return { ...r, category: sortedCats[i] ?? ruleCategory(r.memo, r.kind, cats) ?? cats[cats.length - 1] ?? '', keep: true }
      })
      list = remark(applyCards(list, knownCards), have, knownCards)
      // 처음 보는 카드 표시는 한 번만 물어봄 (답은 카드에 기억)
      const unknown = new Map<string, number>()
      for (const r of list) if (r.card && !matchCard(r.card, knownCards)) unknown.set(r.card, (unknown.get(r.card) ?? 0) + 1)
      setAsks([...unknown].map(([raw, n]) => ({ raw, n, pick: '', name: '', type: '신용', owner: /가족/.test(raw) ? '' : owner })))
      // 엑셀·CSV에서 온 줄만 AI로 항목 고르기 (PDF·사진은 이미 골라 옴, 겹치는 줄은 뺌)
      const need = list.map((_, i) => (sortedCats[i] || isDup(list[i].dup) ? -1 : i)).filter((i) => i >= 0)
      if (need.length) {
        setStage(`AI가 항목 고르는 중 (${need.length}건)`)
        const { data, error } = await supabase.functions.invoke('categorize-ledger', {
          body: { items: need.map((i) => ({ text: list[i].memo, amount: list[i].amount, kind: list[i].kind })), expense, income },
        })
        if (!error && Array.isArray(data?.cats)) {
          list = [...list]
          need.forEach((idx, j) => {
            const c = data.cats[j], r = list[idx]
            if (c && (r.kind === 'expense' ? expense : income).includes(c)) list[idx] = { ...r, category: c }
          })
        } else setBusy('AI 분류를 못 해서 가맹점 이름으로 대략 나눴어요. 필요하면 고쳐주세요.')
      }
      setRows(list)
      setInfo(`${list.length}건 읽음${skipped ? ` · 건너뜀 ${skipped}줄` : ''}. 날짜·금액을 확인하고 저장하세요.`)
    } catch (e) {
      setInfo(e instanceof Error ? e.message : String(e))
    } finally { setRunning(false); setStage('') }
  }
  const doneN = picks.filter((p) => p.state === 'ok' || p.state === 'err').length
  const pct = picks.length ? Math.round(((doneN + (stage && doneN === picks.length ? 0.5 : 0)) / (picks.length + 0.5)) * 100) : 0

  const save = async () => {
    if (!rows || saving) return
    if (!rows.some((r) => r.keep)) return alert('저장할 내역이 없어요.')
    setSaving(true)
    try { await saveRows(rows) } catch (e) { alert(e instanceof Error ? e.message : String(e)) } finally { setSaving(false) }
  }
  const saveRows = async (rows: RowDraft[]) => {
    // 확인하는 사이 다른 기기에서 같은 내역을 넣었을 수 있어 저장 직전에 한 번 더 봄
    const have = await loadExisting(family.id, rows.map((r) => r.date))
    const checked = remark(rows, have, knownCards)
    const late = checked.filter((r, i) => rows[i].keep && !r.keep).length
    if (late) {
      setExisting(have); setRows(checked)
      return alert(`그사이 저장된 내역과 겹치는 ${late}건을 뺐어요. 확인하고 다시 저장해 주세요.`)
    }
    const pick = checked.filter((r) => r.keep)
    const { error } = await supabase.from('ledger_entries').insert(pick.map((r) => ({
      family_id: family.id, date: r.date, kind: r.kind, amount: r.amount, category: r.category || null, owner: r.rowOwner || owner, method: r.method, memo: r.memo || null, source: 'import',
    })))
    if (error) return alert(error.message)
    const months = pick.map((r) => r.date.slice(0, 7)).sort()
    onDone(months[months.length - 1])
  }
  const set = (i: number, p: Partial<NonNullable<typeof rows>[number]>) => setRows(rows!.map((r, j) => (j === i ? { ...r, ...p } : r)))
  const kept = rows?.filter((r) => r.keep) ?? []
  const dupN = rows?.filter((r) => isDup(r.dup)).length ?? 0
  const maybeN = rows?.filter((r) => r.dup === 'maybe').length ?? 0

  return (
    <Modal title="카드·은행 내역 가져오기" onClose={onClose}>
      <p className="hint">카드사·은행에서 받은 엑셀(.xlsx, .xls)·CSV, 명세서 PDF, 영수증·결제내역 사진이나 캡처를 올리세요. 여러 파일을 섞어서 한 번에 고를 수 있어요(최대 20개). 날짜·금액·내용을 찾아 항목까지 자동으로 나눠요.</p>
      <div className="row">
        <Field label="누구 내역인가요? (카드 주인이 정해진 건 자동)"><select value={owner} onChange={(e) => setOwner(e.target.value)}>{owners.map((x) => <option key={x}>{x}</option>)}</select></Field>
        <Field label="파일">
          <label className="file-add">＋ 파일 고르기<input type="file" multiple hidden accept=".xlsx,.xls,.csv,.txt,.pdf,application/pdf,image/*" onChange={(e) => { addFiles(e.target.files); e.target.value = '' }} /></label>
        </Field>
      </div>
      {!!picks.length && (
        <div className="pick-list">
          {picks.map((p) => (
            <div key={p.key} className={`pick ${p.state}`}>
              <span className="pick-icon">{p.ai ? (/\.pdf$/i.test(p.file.name) || p.file.type === 'application/pdf' ? '📄' : '🖼️') : '📊'}</span>
              <span className="pick-name">{p.file.name}<small className="hint"> {(p.file.size / 1024 / 1024).toFixed(1)}MB{p.ai ? ' · AI로 읽기' : ''}</small>
                {p.msg && <small className={p.state === 'err' ? 'pick-err' : 'hint'}>{p.msg}</small>}</span>
              <span className="pick-state">
                {p.state === 'wait' && (running ? '대기' : <button className="ghost" onClick={() => setPicks(picks.filter((x) => x.key !== p.key))} aria-label="빼기">✕</button>)}
                {p.state === 'run' && <span className="spin" aria-label="읽는 중" />}
                {p.state === 'ok' && `✅ ${p.count}건`}
                {p.state === 'err' && '⚠️ 실패'}
              </span>
            </div>
          ))}
        </div>
      )}
      {running && (
        <div className="progress-box">
          <div className="bar"><i style={{ width: `${pct}%` }} /></div>
          <small className="hint">{stage}{doneN < picks.length ? ` · ${doneN}/${picks.length}개 완료` : ''} · {sec}초</small>
        </div>
      )}
      {!!picks.length && !rows && (
        <button className="import-go" disabled={running} onClick={run}>{running ? '분석 중…' : `${picks.length}개 파일 가져오기·분석`}</button>
      )}
      {info && <p className="hint">{info}</p>}
      {rows && dupN > 0 && <p className="hint">🔁 겹치는 {dupN}건은 자동으로 뺐어요. 실제로 두 번 쓴 거라면 체크하세요.</p>}
      {rows && maybeN > 0 && <p className="hint">⚠️ {maybeN}건은 같은 날 같은 금액이 있지만 가게가 달라 보여서 넣었어요. 겹치면 체크를 푸세요.</p>}
      {busy && <p className="hint">{busy}</p>}
      {rows && asks.length > 0 && (
        <div className="card-ask">
          <b>💳 처음 보는 카드가 있어요</b>
          <small className="hint">한 번 알려주면 기억해서 다음부터는 묻지 않아요.</small>
          {asks.map((a, i) => {
            const up = (p: Partial<CardAsk>) => setAsks(asks.map((x, j) => (j === i ? { ...x, ...p } : x)))
            return (
              <div key={a.raw} className="card-ask-row">
                <div><b>"{a.raw}"</b> <small className="hint">{a.n}건</small></div>
                <select value={a.pick} onChange={(e) => up({ pick: e.target.value })}>
                  <option value="">어떤 카드인가요?</option>
                  {knownCards.map((c) => <option key={c.id} value={c.id}>{cardLabel(c)}{c.owner ? ` · ${c.owner}` : ''}</option>)}
                  <option value={NEW_CARD}>+ 새 카드로 등록</option>
                </select>
                {a.pick === NEW_CARD && (
                  <div className="row">
                    <input placeholder="카드 이름 (예: 신한 딥드림)" value={a.name} onChange={(e) => up({ name: e.target.value })} />
                    <select value={a.type} onChange={(e) => up({ type: e.target.value })}>{CARD_TYPES.map((t) => <option key={t}>{t}</option>)}</select>
                    <select value={a.owner} onChange={(e) => up({ owner: e.target.value })}><option value="">누구 카드?</option>{owners.map((x) => <option key={x}>{x}</option>)}</select>
                  </div>
                )}
              </div>
            )
          })}
          <button disabled={asks.some((a) => !a.pick)} onClick={saveAsks}>카드 기억하고 적용</button>
        </div>
      )}
      {rows && (
        <>
          <div className="table-wrap import-table">
            <table className="log-table">
              <thead><tr><th></th><th>날짜</th><th>내용</th><th>항목</th><th>금액</th></tr></thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={i} className={r.keep ? '' : 'off'}>
                    <td><input type="checkbox" checked={r.keep} onChange={(e) => set(i, { keep: e.target.checked })} aria-label="가져오기" /></td>
                    <td>{r.date.slice(5)}</td>
                    <td className="memo">{r.memo}{r.dup && <small className="hint"> ({DUP_LABEL[r.dup]})</small>}{(r.method || r.card) && <small className="hint card-tag"> {r.method && r.method !== '카드' && r.method !== '계좌' ? `💳 ${r.method}` : r.card ?? r.method}{r.rowOwner ? ` · ${r.rowOwner}` : ''}</small>}</td>
                    <td><select value={r.category} onChange={(e) => set(i, { category: e.target.value })}>{(r.kind === 'expense' ? expense : income).map((c) => <option key={c}>{c}</option>)}</select></td>
                    <td className={r.kind === 'income' ? 'inc' : ''}>{r.kind === 'income' ? '+' : ''}{r.amount.toLocaleString('ko-KR')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button disabled={asks.length > 0 || saving || !kept.length} onClick={save}>{asks.length ? '위에서 카드를 먼저 알려주세요' : saving ? '저장 중…' : kept.length ? `${kept.length}건 저장` : '새로 넣을 내역이 없어요'}</button>
        </>
      )}
    </Modal>
  )
}

function OptionsModal({ opts, onClose }: { opts: LedgerOption[]; onClose: () => void }) {
  const family = useFamily()
  const [list, setList] = useState(opts)
  const [cType, setCType] = useState('신용')
  const [cOwner, setCOwner] = useState('')
  const [cLast4, setCLast4] = useState('')
  const ownerNames = list.filter((x) => x.kind === 'owner').map((x) => x.name)
  const [tab, setTab] = useState<LedgerOption['kind']>('expense')
  const [name, setName] = useState('')
  const cur = list.filter((x) => x.kind === tab).sort((a, b) => a.sort - b.sort)
  const add = async () => {
    if (!name.trim()) return
    const extra = tab === 'card' ? { card_type: cType, owner: cOwner || null, last4: cLast4.replace(/\D/g, '').slice(-4) || null } : {}
    const { data, error } = await supabase.from('ledger_options').insert({ family_id: family.id, kind: tab, name: name.trim(), sort: cur.length, ...extra }).select().single()
    if (error) return alert(error.message.includes('duplicate') ? '이미 있어요.' : error.message)
    setList([...list, data as LedgerOption]); setName(''); setCLast4('')
  }
  const del = async (x: LedgerOption) => {
    if (!confirm(`"${x.name}"을(를) 지울까요? 이미 넣은 내역은 그대로 남아요.`)) return
    await supabase.from('ledger_options').delete().eq('id', x.id); setList(list.filter((y) => y.id !== x.id))
  }
  const budget = async (x: LedgerOption, v: string) => {
    const b = Number(v.replace(/[^\d]/g, '')) || null
    await supabase.from('ledger_options').update({ budget: b }).eq('id', x.id)
    setList(list.map((y) => (y.id === x.id ? { ...y, budget: b } : y)))
  }
  return (
    <Modal title="항목·사람·카드 설정" onClose={onClose}>
      <div className="seg kind">
        <button className={tab === 'expense' ? 'on' : ''} onClick={() => setTab('expense')}>지출 항목</button>
        <button className={tab === 'income' ? 'on' : ''} onClick={() => setTab('income')}>수입 항목</button>
        <button className={tab === 'owner' ? 'on' : ''} onClick={() => setTab('owner')}>사람</button>
        <button className={tab === 'card' ? 'on' : ''} onClick={() => setTab('card')}>카드</button>
      </div>
      {tab === 'card' && <p className="hint">카드·계좌를 등록해 두면 내역마다 어느 카드인지 남고, 파일을 가져올 때 "본인790" 같은 표시를 자동으로 알아봐요. 가져오기 중에 처음 보는 카드를 알려주면 여기에 저절로 추가돼요.</p>}
      {tab === 'expense' && <p className="hint">월 예산을 넣으면 항목별 막대에 예산선이 보이고, 정산 때 초과 항목을 알려줘요.</p>}
      <ul className="list">
        {cur.map((x) => (
          <li key={x.id}>
            <span>{tab === 'card' ? <>{cardLabel(x)}{x.owner && <small className="hint"> · {x.owner}</small>}{!!x.aliases?.length && <small className="hint"><br />파일 표시: {x.aliases.join(', ')}</small>}</> : x.name}</span>
            <span className="row" style={{ alignItems: 'center' }}>
              {tab === 'expense' && <input className="budget-input" inputMode="numeric" placeholder="월 예산" defaultValue={x.budget ? x.budget.toLocaleString('ko-KR') : ''} onBlur={(e) => budget(x, e.target.value)} />}
              <button className="ghost" aria-label="삭제" onClick={() => del(x)}>✕</button>
            </span>
          </li>
        ))}
      </ul>
      <div className="row">
        <Field label={tab === 'card' ? '카드 이름' : '새로 추가'}><input value={name} placeholder={tab === 'card' ? '예: 신한 딥드림' : ''} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} /></Field>
        {tab !== 'card' && <button onClick={add}>추가</button>}
      </div>
      {tab === 'card' && (
        <div className="row">
          <Field label="종류"><select value={cType} onChange={(e) => setCType(e.target.value)}>{CARD_TYPES.map((t) => <option key={t}>{t}</option>)}</select></Field>
          <Field label="누구 카드"><select value={cOwner} onChange={(e) => setCOwner(e.target.value)}><option value="">-</option>{ownerNames.map((x) => <option key={x}>{x}</option>)}</select></Field>
          <Field label="끝 4자리"><input inputMode="numeric" value={cLast4} onChange={(e) => setCLast4(e.target.value)} placeholder="선택" /></Field>
          <button onClick={add}>추가</button>
        </div>
      )}
    </Modal>
  )
}
