import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useFamily, useRows } from '../lib/app'
import { fmt, today } from '../lib/dates'
import {
  type Analysis, type OdoLog, type Vehicle,
  analyze, dnum, n0, parseBulk, period, periodIndexOf, signed, SAFE_RATIO,
} from '../lib/mileage'
import { Empty, Field, Modal, PageHeader } from '../components/ui'

const blankCar = { name: '', plate: '', start_date: '', start_km: 0, annual_limit: 15000, notes: '' }
type CarDraft = typeof blankCar & { id?: string }
type LogDraft = { id?: string; date: string; km: string; note: string }

export default function CarPage() {
  const family = useFamily()
  const cars = useRows<Vehicle>('vehicles', { order: 'created_at', ascending: true })
  const [carId, setCarId] = useState<string | null>(localStorage.getItem('fn:car'))
  const car = cars.rows.find((c) => c.id === carId) ?? cars.rows[0] ?? null
  const [logs, setLogs] = useState<OdoLog[]>([])
  const [carEdit, setCarEdit] = useState<CarDraft | null>(null)
  const [logEdit, setLogEdit] = useState<LogDraft | null>(null)
  const [bulk, setBulk] = useState<string | null>(null)
  const [pIndex, setPIndex] = useState<number | null>(null)

  const loadLogs = async () => {
    if (!car) return setLogs([])
    const { data, error } = await supabase.from('odometer_logs').select('*').eq('vehicle_id', car.id).order('date')
    if (error) console.error(error)
    setLogs((data ?? []) as OdoLog[])
  }
  useEffect(() => { loadLogs() }, [car?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const lastLog = logs[logs.length - 1]
  const curIndex = car ? periodIndexOf(car, lastLog?.date ?? today()) : 0
  const idx = pIndex ?? curIndex
  const p = car ? period(car, idx) : null
  const a = car && p ? analyze(car, logs, p) : null

  const saveCar = async () => {
    if (!carEdit) return
    const { id, ...rest } = carEdit
    if (!rest.name || !rest.start_date) return alert('차 이름과 운행 시작일을 넣어주세요.')
    const row = { ...rest, plate: rest.plate || null, notes: rest.notes || null, start_km: Number(rest.start_km) || 0, annual_limit: Number(rest.annual_limit) || 15000, family_id: family.id }
    const res = id ? await supabase.from('vehicles').update(row).eq('id', id).select().single() : await supabase.from('vehicles').insert(row).select().single()
    if (res.error) return alert(res.error.message)
    setCarEdit(null); await cars.reload(); pick(res.data.id)
  }
  const removeCar = async (id: string) => {
    if (!confirm('이 차와 주행 기록을 모두 삭제할까요?')) return
    await supabase.from('vehicles').delete().eq('id', id); setCarEdit(null); cars.reload()
  }
  const pick = (id: string) => { localStorage.setItem('fn:car', id); setCarId(id); setPIndex(null) }

  const saveLog = async () => {
    if (!logEdit || !car) return
    const km = Number(logEdit.km.replace(/[,\s]/g, ''))
    if (!logEdit.date || !km) return alert('날짜와 계기판 km를 넣어주세요.')
    const others = logs.filter((l) => l.id !== logEdit.id)
    const before = [...others].reverse().find((l) => l.date <= logEdit.date)
    const after = others.find((l) => l.date > logEdit.date)
    if ((before && km < before.km) || (after && km > after.km)) {
      if (!confirm(`앞뒤 기록과 맞지 않아요 (${before ? `${fmt(before.date)} ${n0(before.km)}km` : ''}${after ? ` ~ ${fmt(after.date)} ${n0(after.km)}km` : ''}). 그래도 저장할까요?`)) return
    }
    const row = { date: logEdit.date, km, note: logEdit.note || null, vehicle_id: car.id, family_id: family.id }
    const { error } = logEdit.id ? await supabase.from('odometer_logs').update(row).eq('id', logEdit.id) : await supabase.from('odometer_logs').insert(row)
    if (error) return alert(error.message)
    setLogEdit(null); setPIndex(null); loadLogs()
  }
  const removeLog = async (id: string) => {
    if (!confirm('이 기록을 삭제할까요?')) return
    await supabase.from('odometer_logs').delete().eq('id', id); setLogEdit(null); loadLogs()
  }
  const saveBulk = async () => {
    if (!car || bulk === null) return
    const rows = parseBulk(bulk)
    if (!rows.length) return alert('읽을 수 있는 줄이 없어요. "2025-07-31 1741" 형식으로 한 줄에 하나씩 넣어주세요.')
    const have = new Set(logs.map((l) => `${l.date}|${l.km}`))
    const fresh = rows.filter((r) => !have.has(`${r.date}|${r.km}`))
    if (!confirm(`${fresh.length}건을 저장할까요?${rows.length - fresh.length ? ` (이미 있는 ${rows.length - fresh.length}건은 건너뜀)` : ''}`)) return
    const { error } = await supabase.from('odometer_logs').insert(fresh.map((r) => ({ ...r, vehicle_id: car.id, family_id: family.id })))
    if (error) return alert(error.message)
    setBulk(null); setPIndex(null); loadLogs()
  }

  if (cars.loading) return <p className="hint">불러오는 중…</p>

  return (
    <div className="car">
      <PageHeader title="🚗 차량 주행거리" action={car && <button onClick={() => setLogEdit({ date: today(), km: '', note: '' })}>+ km 기록</button>} />

      {!car && (
        <>
          <Empty>연간 주행거리를 관리할 차를 먼저 등록하세요.</Empty>
          <button className="block" onClick={() => setCarEdit({ ...blankCar })}>+ 차 등록</button>
        </>
      )}

      {car && (
        <>
          <div className="toolbar">
            {cars.rows.length > 1 && (
              <select value={car.id} onChange={(e) => pick(e.target.value)}>
                {cars.rows.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            )}
            <PeriodSelect car={car} max={Math.max(curIndex, periodIndexOf(car, today()))} value={idx} onChange={setPIndex} />
            <button className="ghost" onClick={() => setCarEdit({ ...blankCar, ...car, plate: car.plate ?? '', notes: car.notes ?? '' })}>차 정보</button>
            <button className="ghost" onClick={() => setCarEdit({ ...blankCar })}>+ 차</button>
          </div>

          {p && !a && <Empty>{fmt(p.start)} ~ {fmt(p.end)} 기간의 기록이 아직 없어요. 계기판 km를 기록해보세요.</Empty>}
          {a && <Dashboard car={car} a={a} />}
          {a && <MileageChart car={car} logs={logs} a={a} />}
          <LogTable car={car} logs={logs} onOpen={(l) => setLogEdit({ id: l.id, date: l.date, km: String(l.km), note: l.note ?? '' })} />
          <div className="toolbar">
            <button className="secondary" onClick={() => setBulk('')}>여러 기록 붙여넣기</button>
          </div>
        </>
      )}

      {carEdit && (
        <Modal title={carEdit.id ? '차 정보' : '차 등록'} onClose={() => setCarEdit(null)}>
          <Field label="차 이름"><input value={carEdit.name} onChange={(e) => setCarEdit({ ...carEdit, name: e.target.value })} placeholder="예: 우리 차" /></Field>
          <Field label="차량 번호 (선택)"><input value={carEdit.plate} onChange={(e) => setCarEdit({ ...carEdit, plate: e.target.value })} /></Field>
          <div className="row">
            <Field label="운행 시작일 (1년 단위 기준)"><input type="date" value={carEdit.start_date} onChange={(e) => setCarEdit({ ...carEdit, start_date: e.target.value })} /></Field>
            <Field label="그날 계기판 km"><input inputMode="numeric" value={carEdit.start_km} onChange={(e) => setCarEdit({ ...carEdit, start_km: Number(e.target.value.replace(/\D/g, '')) })} /></Field>
          </div>
          <Field label="연간 주행거리 상한 (km)"><input inputMode="numeric" value={carEdit.annual_limit} onChange={(e) => setCarEdit({ ...carEdit, annual_limit: Number(e.target.value.replace(/\D/g, '')) })} /></Field>
          <Field label="메모"><textarea value={carEdit.notes} onChange={(e) => setCarEdit({ ...carEdit, notes: e.target.value })} /></Field>
          <div className="row">
            <button onClick={saveCar}>저장</button>
            {carEdit.id && <button className="danger" onClick={() => removeCar(carEdit.id!)}>삭제</button>}
          </div>
        </Modal>
      )}

      {logEdit && (
        <Modal title={logEdit.id ? 'km 기록 수정' : 'km 기록'} onClose={() => setLogEdit(null)}>
          <Field label="날짜"><input type="date" value={logEdit.date} onChange={(e) => setLogEdit({ ...logEdit, date: e.target.value })} /></Field>
          <Field label="계기판 누적 km"><input inputMode="numeric" autoFocus value={logEdit.km} onChange={(e) => setLogEdit({ ...logEdit, km: e.target.value })} placeholder={lastLog ? `마지막 ${n0(lastLog.km)}` : ''} /></Field>
          <Field label="메모 (선택)"><input value={logEdit.note} onChange={(e) => setLogEdit({ ...logEdit, note: e.target.value })} placeholder="예: 날짜 대략" /></Field>
          <div className="row">
            <button onClick={saveLog}>저장</button>
            {logEdit.id && <button className="danger" onClick={() => removeLog(logEdit.id!)}>삭제</button>}
          </div>
        </Modal>
      )}

      {bulk !== null && (
        <Modal title="여러 기록 붙여넣기" onClose={() => setBulk(null)}>
          <p className="hint">한 줄에 하나씩 "날짜 km" 형식으로 넣으세요. 예: 2025-07-31 1,741</p>
          <textarea rows={8} value={bulk} onChange={(e) => setBulk(e.target.value)} placeholder={'2025-07-31 1741\n2025-09-19 3792'} />
          <p className="hint">{parseBulk(bulk).length}건 인식됨</p>
          <button onClick={saveBulk}>저장</button>
        </Modal>
      )}
    </div>
  )
}

function PeriodSelect({ car, max, value, onChange }: { car: Vehicle; max: number; value: number; onChange: (i: number) => void }) {
  const opts = Array.from({ length: max + 1 }, (_, i) => period(car, i))
  return (
    <select value={value} onChange={(e) => onChange(Number(e.target.value))}>
      {opts.map((o) => <option key={o.index} value={o.index}>{o.index + 1}년차 ({fmt(o.start).slice(2)} ~ {fmt(o.end).slice(2)})</option>)}
    </select>
  )
}

const STATUS = {
  exceeded: { icon: '⛔', cls: 'critical', label: '상한 초과' },
  over: { icon: '⚠️', cls: 'serious', label: '초과 예상' },
  tight: { icon: '🟡', cls: 'warning', label: '빠듯함' },
  ok: { icon: '✅', cls: 'good', label: '여유' },
} as const

export function Dashboard({ car, a }: { car: Vehicle; a: Analysis }) {
  const limit = a.cumLimit
  const s = STATUS[a.status]
  const pct = Math.min(100, (a.used / limit) * 100)
  const tgtPct = Math.min(100, (a.target / limit) * 100)
  return (
    <>
      <div className={`card car-status ${s.cls}`}>
        <div className="car-status-head"><span>{s.icon} {s.label}</span><small className="hint">{fmt(a.asOf)} 기준{a.closed ? ' (마감)' : ''}</small></div>
        <Advice car={car} a={a} />
      </div>

      <div className="card">
        <div className="car-hero">
          <div><small className="hint">총 주행 ({a.p.index + 1}년차 상한까지)</small><b>{n0(a.used)}</b><span> / {n0(limit)} km</span></div>
          <div className="right"><small className="hint">남은 거리</small><b>{n0(Math.max(0, a.remain))}</b><span> km</span></div>
        </div>
        <div className="meter" role="img" aria-label={`상한의 ${pct.toFixed(0)}% 사용, 목표 페이스 ${tgtPct.toFixed(0)}%`}>
          <div className="meter-fill" style={{ width: `${pct}%` }} />
          <div className="meter-tick" style={{ left: `${tgtPct}%` }} title="오늘까지 목표" />
        </div>
        <div className="meter-legend hint"><span>■ 실제 {pct.toFixed(0)}%</span><span>│ 목표 페이스 {tgtPct.toFixed(0)}%</span></div>

        <div className="stat-grid">
          <Stat label="계기판" value={`${n0(a.odo)} km`} sub={a.finalEstimated ? '기간 끝 추정' : undefined} />
          <Stat label="목표 대비" value={`${signed(a.diff)} km`} sub={a.diff > 0 ? '목표보다 많이 탐' : a.diff < 0 ? '목표보다 적게 탐' : '목표와 같음'} />
          <Stat label={`이 속도면 ${a.p.index + 1}년차 끝`} value={`${n0(a.projected)} km`} sub={a.projected > limit ? `${n0(a.projected - limit)} km 초과` : `${n0(limit - a.projected)} km 여유`} />
          <Stat label="평균 속도" value={`${a.pace.toFixed(1)} km/일`} sub={a.recentPace !== null ? `최근 ${a.recentPace.toFixed(1)} km/일` : undefined} />
          {!a.closed && <Stat label="남은 기간 하루" value={`${Math.max(0, a.daily).toFixed(1)} km`} sub={`주 ${n0(Math.max(0, a.weekly))} · 월 ${n0(Math.max(0, a.monthly))}`} />}
          {!a.closed && <Stat label="남은 일수" value={`${a.remainDays}일`} sub={`${fmt(a.p.end)}까지`} />}
        </div>
        <p className="hint small-note">
          상한은 해마다 {n0(car.annual_limit)} km씩 누적돼요 ({a.p.index + 1}년차: {fmt(a.p.start)} ~ {fmt(a.p.end)}, 누적 {n0(limit)} km). 운행 시작 계기판 {n0(car.start_km)} km 기준.
        </p>
      </div>
    </>
  )
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return <div className="stat"><small className="hint">{label}</small><b>{value}</b>{sub && <small className="hint">{sub}</small>}</div>
}

function Advice({ car, a }: { car: Vehicle; a: Analysis }) {
  const limit = a.cumLimit
  const safe = Math.round(limit - car.annual_limit * (1 - SAFE_RATIO))
  if (a.closed) {
    return <p>{a.p.index + 1}년차가 끝났을 때 총 {n0(a.used)} km{a.finalEstimated ? '(추정)' : ''}, 누적 상한 {n0(limit)} km보다 {a.used > limit ? `${n0(a.used - limit)} km 많았어요.` : `${n0(limit - a.used)} km 적었어요. 남은 만큼은 다음 해로 이어져요.`}</p>
  }
  const now = a.recentPace ?? a.pace
  if (a.status === 'exceeded') return <p>이미 상한을 {n0(a.used - limit)} km 넘었어요. 남은 {a.remainDays}일은 가능한 한 운행을 줄이세요.</p>
  if (a.status === 'over') {
    return (
      <p>
        지금 속도(하루 {a.pace.toFixed(1)} km)면 {a.hitDate ? <b>{fmt(a.hitDate)}</b> : '기간 안'}에 {n0(limit)} km를 넘겨요.
        남은 {a.remainDays}일 동안 <b>하루 {Math.max(0, a.safeDaily).toFixed(0)} km</b>(주 {n0(Math.max(0, a.safeDaily * 7))} km) 이하로 줄이면 {n0(safe)} km 안쪽으로 마칠 수 있어요.
      </p>
    )
  }
  if (a.status === 'tight') {
    return <p>상한에 가깝게 갈 속도예요. 여유를 두려면 하루 <b>{Math.max(0, a.safeDaily).toFixed(0)} km</b>(주 {n0(Math.max(0, a.safeDaily * 7))} km) 이하를 권해요.</p>
  }
  return (
    <p>
      여유 있어요. {fmt(a.p.end)}까지 남은 {n0(a.remain)} km를 {a.remainDays}일에 나누면 하루 최대 {a.daily.toFixed(0)} km까지 가능해요.
      {now > a.safeDaily && a.safeDaily > 0 ? ` 다만 최근 속도(하루 ${now.toFixed(0)} km)가 권장(${a.safeDaily.toFixed(0)} km)보다 빨라요.` : ` 지금처럼 타면 약 ${n0(a.projected)} km로 마칠 예정이에요.`}
    </p>
  )
}

/** 누적 그래프 (운행 시작부터): 목표 페이스(회색 점선), 실제(파랑), 예상(파랑 점선), 누적 상한 */
export function MileageChart({ car, logs, a }: { car: Vehicle; logs: OdoLog[]; a: Analysis }) {
  const [sel, setSel] = useState<number | null>(null)
  const { p } = a
  const annual = car.annual_limit
  const limit = a.cumLimit
  const s0 = car.start_date
  const pts = useMemo(() => {
    const list = [{ date: s0, used: 0, km: car.start_km, est: false },
      ...logs.filter((l) => l.date > s0 && l.date <= p.end).map((l) => ({ date: l.date, used: l.km - car.start_km, km: l.km, est: false }))]
    if (a.closed) list.push({ date: p.end, used: a.used, km: a.odo, est: a.finalEstimated })
    return list
  }, [logs, p, a, car, s0])

  const W = 340, H = 230, L = 44, R = 12, T = 14, B = 26
  const total = dnum(p.end) - dnum(s0)
  const yMax = Math.max(limit, a.projected, a.used) * 1.06
  const x = (d: string) => L + ((dnum(d) - dnum(s0)) / total) * (W - L - R)
  const y = (v: number) => T + (1 - v / yMax) * (H - T - B)
  const step = yMax > 40000 ? 10000 : 5000
  const ticks = Array.from({ length: Math.floor(yMax / step) + 1 }, (_, i) => i * step)
  const years = Array.from({ length: p.index + 1 }, (_, i) => period(car, i))
  const months = Array.from({ length: 12 * (p.index + 1) }, (_, i) => {
    const d = new Date(Date.UTC(+s0.slice(0, 4), +s0.slice(5, 7) - 1 + i + 1, 1))
    return d.toISOString().slice(0, 10)
  }).filter((d) => d <= p.end)
  const every = p.index === 0 ? 2 : p.index === 1 ? 3 : 6
  const last = pts[pts.length - 1]
  const s = sel !== null ? pts[sel] : null
  const tgt = (d: string) => (annual * (dnum(d) - dnum(s0))) / 365

  return (
    <div className="card chart-card">
      <div className="chart-legend">
        <span><i className="sw actual" />실제</span>
        <span><i className="sw target" />목표 페이스</span>
        {!a.closed && <span><i className="sw proj" />이 속도면</span>}
      </div>
      <div className="chart-tip">
        {s ? <>{fmt(s.date)} · 계기판 {n0(s.km)} km{s.est ? ' (추정)' : ''} · 누적 <b>{n0(s.used)}</b> km (목표 {n0(tgt(s.date))})</> : <span className="hint">점을 누르면 자세히 보여요</span>}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="chart" onMouseLeave={() => setSel(null)}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} className="grid" />
            <text x={L - 6} y={y(t) + 4} className="axis" textAnchor="end">{t ? `${t / 1000}k` : '0'}</text>
          </g>
        ))}
        {months.map((m, i) => i % every === 0 && (
          <text key={m} x={x(m)} y={H - 8} className="axis" textAnchor="middle">{Number(m.slice(5, 7)) === 1 ? `${m.slice(2, 4)}.1` : `${Number(m.slice(5, 7))}월`}</text>
        ))}
        {years.map((yr) => (
          <g key={yr.index}>
            <line x1={x(yr.end)} x2={x(yr.end)} y1={y(annual * (yr.index + 1))} y2={H - B} className="year" />
            <line x1={x(yr.start)} x2={x(yr.end)} y1={y(annual * (yr.index + 1))} y2={y(annual * (yr.index + 1))} className="limit" />
            <text x={x(yr.start) + 3} y={y(annual * (yr.index + 1)) - 5} className="axis strong">{yr.index + 1}년차 상한 {n0(annual * (yr.index + 1))}</text>
          </g>
        ))}
        <line x1={x(s0)} y1={y(0)} x2={x(p.end)} y2={y(tgt(p.end))} className="target" />
        {!a.closed && <line x1={x(last.date)} y1={y(last.used)} x2={x(p.end)} y2={y(a.projected)} className="proj" />}
        {!a.closed && <text x={W - R} y={y(a.projected) + (a.projected > limit ? -6 : 14)} className="axis" textAnchor="end">예상 {n0(a.projected)}</text>}
        <polyline points={pts.map((q) => `${x(q.date)},${y(q.used)}`).join(' ')} className="actual" />
        {pts.map((q, i) => (
          <g key={i} onMouseEnter={() => setSel(i)} onClick={() => setSel(i)}>
            <circle cx={x(q.date)} cy={y(q.used)} r={14} className="hit" />
            <circle cx={x(q.date)} cy={y(q.used)} r={sel === i ? 6 : 4} className={`dot${q.est ? ' est' : ''}`} />
          </g>
        ))}
        {s && <line x1={x(s.date)} x2={x(s.date)} y1={T} y2={H - B} className="cross" />}
      </svg>
    </div>
  )
}

export function LogTable({ car, logs, onOpen }: { car: Vehicle; logs: OdoLog[]; onOpen: (l: OdoLog) => void }) {
  if (!logs.length) return null
  return (
    <div className="card table-card">
      <h3 className="home-title">기록 ({logs.length}건)</h3>
      <div className="table-wrap">
        <table className="log-table">
          <thead><tr><th>날짜</th><th>계기판</th><th>직전 대비</th><th>목표 누적</th><th>목표 대비</th></tr></thead>
          <tbody>
            {[...logs].reverse().map((l) => {
              const i = logs.indexOf(l)
              const prev = i > 0 ? logs[i - 1] : null
              const used = l.km - car.start_km
              const tgt = (car.annual_limit * (dnum(l.date) - dnum(car.start_date))) / 365
              const diff = used - tgt
              return (
                <tr key={l.id} onClick={() => onOpen(l)}>
                  <td>{fmt(l.date).slice(2)}{l.note && <small className="hint"> *</small>}</td>
                  <td>{n0(l.km)}</td>
                  <td>{prev ? `+${n0(l.km - prev.km)}` : ''}</td>
                  <td>{n0(tgt + car.start_km)}</td>
                  <td className={diff > 0 ? 'neg' : 'pos'}>{signed(diff)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <p className="hint">줄을 누르면 고치거나 지울 수 있어요. 목표 대비가 + 면 목표 페이스보다 많이 탄 것이에요. * 는 메모 있음.</p>
    </div>
  )
}

/** 홈 화면용 한 줄 요약 (차가 등록된 경우만) */
export function CarSummary() {
  const family = useFamily()
  const [info, setInfo] = useState<{ car: Vehicle; a: Analysis }[]>([])
  useEffect(() => {
    (async () => {
      const { data: cars } = await supabase.from('vehicles').select('*').eq('family_id', family.id).order('created_at')
      if (!cars?.length) return setInfo([])
      const { data: logs } = await supabase.from('odometer_logs').select('*').eq('family_id', family.id).order('date')
      const out: { car: Vehicle; a: Analysis }[] = []
      for (const car of cars as Vehicle[]) {
        const mine = ((logs ?? []) as OdoLog[]).filter((l) => l.vehicle_id === car.id)
        const last = mine[mine.length - 1]
        if (!last) continue
        const a = analyze(car, mine, period(car, periodIndexOf(car, last.date)))
        if (a) out.push({ car, a })
      }
      setInfo(out)
    })()
  }, [family.id])
  if (!info.length) return null
  return (
    <section className="card home-list">
      {info.map(({ car, a }) => (
        <Link key={car.id} to="/car" className="row-link car-mini">
          <span>{STATUS[a.status].icon} 🚗 {car.name}</span>
          <span className="hint">
            {n0(a.used)} / {n0(a.cumLimit)} km{a.closed ? '' : ` · 하루 ${Math.max(0, a.daily).toFixed(0)} km까지`}
          </span>
        </Link>
      ))}
    </section>
  )
}
