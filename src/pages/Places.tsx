/**
 * 기록 › 갈만한 곳 (/places): 나중에 가 보고 싶은 곳을 모아 두고 골라 쓰기
 * - 장소 이름이나 핵심만 적으면 후보를 찾아 "이 장소가 맞나요?" 확인
 * - 확인한 장소의 주소·전화·영업시간·핵심 정보·알아둘 점을 AI가 채워 줌 (저장 전에 고칠 수 있음)
 * - 가볼 곳 / 다녀온 곳(별점), 일정에 넣기, 여행 세부 일정에 넣기
 */
import { Suspense, lazy, useMemo, useRef, useState } from 'react'
import TaskProgress from '../components/TaskProgress'
import { supabase } from '../lib/supabase'
import { useFamily, useRows } from '../lib/app'
import { today } from '../lib/dates'
import type { Trip } from '../lib/types'
import { Empty, Field, Modal, PageHeader } from '../components/ui'
import RecordTabs from '../components/RecordTabs'
import {
  CAT_ICON, PLACE_CATS, PLACE_KINDS, areaOf, kindOf, distKm, geocodePlaces, kakaoMap, naverMap, placeDetail, searchPlaces,
  type Place, type PlaceCandidate, type PlaceDetail,
} from '../lib/places'

const DETAIL_STEPS = ['장소 확인', '웹에서 정보 찾기', '주소·연락처·영업시간 정리', '핵심 정보·알아둘 점 정리', '마무리']
const PlaceMap = lazy(() => import('../components/PlaceMap'))

type Draft = {
  id?: string; name: string; category: string; kind: string; region: string; address: string; phone: string; hours: string
  website: string; map_url: string; summary: string; highlights: string; tips: string; tags: string; memo: string
  sources: { title: string; url: string }[]; info_checked_at: string | null; grounded?: boolean
  lat?: number | null; lng?: number | null
}
const blank: Draft = { name: '', category: '기타', kind: '', region: '', address: '', phone: '', hours: '', website: '', map_url: '', summary: '', highlights: '', tips: '', tags: '', memo: '', sources: [], info_checked_at: null }
const fromPlace = (p: Place): Draft => ({
  id: p.id, name: p.name, category: p.category, kind: p.kind ?? '', region: p.region ?? '', address: p.address ?? '', phone: p.phone ?? '', hours: p.hours ?? '',
  website: p.website ?? '', map_url: p.map_url ?? '', summary: p.summary ?? '', highlights: p.highlights.join('\n'), tips: p.tips ?? '',
  tags: p.tags.join(', '), memo: p.memo ?? '', sources: p.sources ?? [], info_checked_at: p.info_checked_at,
  lat: p.lat, lng: p.lng,
})
/** AI 결과를 초안에 합치기. 카카오 등으로 확인된 주소·전화는 그대로 둠 */
const merge = (d: Draft, x: PlaceDetail, keepConfirmed: boolean): Draft => ({
  ...d,
  name: d.name || x.name, category: x.category || d.category, kind: x.kind || d.kind, region: x.region || d.region,
  address: keepConfirmed && d.address ? d.address : x.address || d.address,
  phone: keepConfirmed && d.phone ? d.phone : x.phone || d.phone,
  hours: x.hours || d.hours, website: x.website || d.website, summary: x.summary || d.summary,
  highlights: x.highlights.length ? x.highlights.join('\n') : d.highlights, tips: x.tips || d.tips,
  tags: x.tags.length ? x.tags.join(', ') : d.tags, sources: x.sources.length ? x.sources : d.sources,
  info_checked_at: new Date().toISOString(), grounded: x.grounded,
})

type AddStep =
  | { step: 'query'; query: string; memo: string; error?: string }
  | { step: 'searching'; query: string; memo: string }
  | { step: 'pick'; query: string; memo: string; candidates: PlaceCandidate[]; grounded: boolean }
  | { step: 'filling'; name: string; base: Draft }

export default function Places() {
  const family = useFamily()
  const { rows, loading, reload } = useRows<Place>('places')
  const trips = useRows<Trip>('trips', { order: 'start_date' })
  const [tab, setTab] = useState<'want' | 'visited'>('want')
  // group: 위 단계 종류(놀거리·여행지…), cat: 그 아래 세부 종류
  const [group, setGroup] = useState('전체')
  const [cat, setCat] = useState('전체')
  const [text, setText] = useState('')
  const [add, setAdd] = useState<AddStep | null>(null)
  const [edit, setEdit] = useState<Draft | null>(null)
  const [view, setView] = useState<Place | null>(null)
  const [busy, setBusy] = useState<Place | null>(null)
  // 진행 중인 요청 번호. 그만두기를 누르면 올려서 늦게 온 결과를 버림
  const run = useRef(0)
  const [toCal, setToCal] = useState<{ date: string; time: string } | null>(null)
  const [toTrip, setToTrip] = useState<{ trip_id: string; day: string } | null>(null)
  const [mode, setMode] = useState<'list' | 'map'>('list')
  const [locating, setLocating] = useState('')

  // 지도 보기: 좌표 없는 장소는 주소로 좌표를 찾아 저장
  const openMap = () => { setMode('map'); fillCoords() }
  const fillCoords = async () => {
    const missing = rows.filter((p) => p.lat == null && (p.address || p.name))
    if (!missing.length) return
    setLocating(`${missing.length}곳 위치 찾는 중…`)
    try {
      const { coords } = await geocodePlaces(missing.map((p) => ({ id: p.id, name: p.name, address: p.address })))
      await Promise.all(coords.map((c) => supabase.from('places').update({ lat: c.lat, lng: c.lng }).eq('id', c.id)))
      const failed = missing.length - coords.length
      setLocating(failed ? `${failed}곳은 주소로 위치를 못 찾았어요. 주소를 고치면 지도에 나와요.` : '')
      reload()
    } catch (e) { setLocating(`위치를 찾지 못했어요: ${(e as Error).message}`) }
  }

  const [area, setArea] = useState('전체')
  const [tag, setTag] = useState('')
  const [sort, setSort] = useState<'recent' | 'name' | 'near'>('recent')
  const [here, setHere] = useState<{ lat: number; lng: number } | null>(null)
  const [showFilter, setShowFilter] = useState(false)

  const byStatus = useMemo(() => rows.filter((p) => p.status === tab), [rows, tab])
  const inTab = useMemo(() => byStatus.filter((p) => group === '전체' || p.category === group), [byStatus, group])
  const list = useMemo(() => {
    const t = text.trim().toLowerCase()
    const out = inTab.filter((p) => (cat === '전체' || kindOf(p) === cat) && (area === '전체' || areaOf(p) === area) &&
      (!tag || p.tags.includes(tag)) &&
      (!t || [p.name, p.region, p.address, p.summary, p.memo, ...p.tags].some((v) => v?.toLowerCase().includes(t))))
    if (sort === 'name') out.sort((a, b) => a.name.localeCompare(b.name, 'ko'))
    else if (sort === 'near' && here) {
      const d = (p: Place) => (p.lat != null && p.lng != null ? distKm(here, { lat: p.lat, lng: p.lng }) : Infinity)
      out.sort((a, b) => d(a) - d(b))
    }
    return out
  }, [inTab, cat, area, tag, text, sort, here])
  // 지역·태그는 많은 순으로
  const countBy = (vals: string[]) => [...vals.reduce((m, v) => m.set(v, (m.get(v) ?? 0) + 1), new Map<string, number>())].sort((a, b) => b[1] - a[1])
  const areas = countBy(inTab.map(areaOf).filter(Boolean))
  const tags = countBy(inTab.flatMap((p) => p.tags)).slice(0, 12)
  const groups = PLACE_CATS.map((c) => [c, byStatus.filter((p) => p.category === c).length] as [string, number]).filter(([, n]) => n > 0)
  const kinds = countBy(inTab.map(kindOf))
  const filtered = area !== '전체' || !!tag || !!text.trim()
  const resetFilter = () => { setArea('전체'); setTag(''); setText('') }

  // 가까운 순: 내 위치를 한 번 묻고, 좌표 없는 장소는 위치를 찾아 둠
  const sortNear = () => {
    if (!navigator.geolocation) return alert('이 기기에서는 위치를 쓸 수 없어요')
    setLocating('내 위치 확인 중…')
    navigator.geolocation.getCurrentPosition(
      (pos) => { setHere({ lat: pos.coords.latitude, lng: pos.coords.longitude }); setSort('near'); setLocating(''); fillCoords() },
      () => { setLocating(''); alert('위치 권한이 없어서 가까운 순으로 볼 수 없어요') },
      { timeout: 10000, maximumAge: 300000 },
    )
  }
  const counts = { want: rows.filter((p) => p.status === 'want').length, visited: rows.filter((p) => p.status === 'visited').length }

  // ── 추가: 찾기 → 이 장소가 맞나요? → 정보 채우기 → 확인·저장
  const search = async (query: string, memo: string) => {
    if (!query.trim()) return
    setAdd({ step: 'searching', query, memo })
    const id = ++run.current
    try {
      const r = await searchPlaces(query.trim())
      if (id !== run.current) return
      if (!r.candidates.length) return setAdd({ step: 'query', query, memo, error: '찾지 못했어요. 지역 이름을 붙여 보세요 (예: 강릉 툇마루).' })
      setAdd({ step: 'pick', query, memo, candidates: r.candidates, grounded: r.grounded })
    } catch (e) {
      if (id !== run.current) return
      setAdd({ step: 'query', query, memo, error: (e as Error).message })
    }
  }
  const confirm = async (c: PlaceCandidate | null, memo: string, query: string) => {
    const base: Draft = c
      ? { ...blank, name: c.name, category: c.category, region: c.region, address: c.address, phone: c.phone ?? '', map_url: c.map_url ?? '', summary: c.summary, memo, lat: c.lat ?? null, lng: c.lng ?? null }
      : { ...blank, name: query.trim(), memo }
    setAdd({ step: 'filling', name: base.name, base })
    const id = ++run.current
    try {
      const x = await placeDetail(base.name, base.address, memo || undefined)
      if (id !== run.current) return
      setEdit(merge(base, x, !!c?.phone || !!c?.map_url))
    } catch (e) {
      if (id !== run.current) return
      alert(`자세한 정보를 채우지 못했어요: ${(e as Error).message}\n찾은 내용만 넣어 둘게요.`)
      setEdit(base)
    }
    setAdd(null)
  }
  const refresh = async (p: Place) => {
    setBusy(p)
    const id = ++run.current
    try {
      const x = await placeDetail(p.name, p.address ?? '')
      if (id !== run.current) return
      setView(null); setEdit(merge(fromPlace(p), x, !!p.map_url))
    } catch (e) { if (id === run.current) alert((e as Error).message) }
    if (id === run.current) setBusy(null)
  }

  const save = async () => {
    if (!edit || !edit.name.trim()) return
    const n = (s: string) => s.trim() || null
    const row = {
      family_id: family.id, name: edit.name.trim(), category: edit.category, kind: n(edit.kind), region: n(edit.region), address: n(edit.address),
      phone: n(edit.phone), hours: n(edit.hours), website: n(edit.website), map_url: n(edit.map_url), summary: n(edit.summary),
      highlights: edit.highlights.split('\n').map((s) => s.replace(/^[-•·]\s*/, '').trim()).filter(Boolean),
      tips: n(edit.tips), tags: edit.tags.split(/[,#]/).map((s) => s.trim()).filter(Boolean), memo: n(edit.memo),
      sources: edit.sources, info_checked_at: edit.info_checked_at,
      lat: edit.lat ?? null, lng: edit.lng ?? null,
    }
    // 주소를 고쳤으면 좌표는 지도 볼 때 다시 찾음
    const before = rows.find((p) => p.id === edit.id)
    if (before && (before.address ?? '') !== edit.address.trim()) { row.lat = null; row.lng = null }
    const { data, error } = edit.id
      ? await supabase.from('places').update(row).eq('id', edit.id).select().single()
      : await supabase.from('places').insert(row).select().single()
    if (error) return alert(error.message)
    setEdit(null); reload(); setView(data as Place)
  }
  const setStatus = async (p: Place, patch: Partial<Place>) => {
    const { data, error } = await supabase.from('places').update(patch).eq('id', p.id).select().single()
    if (error) return alert(error.message)
    setView(data as Place); reload()
  }
  const remove = async (p: Place) => {
    if (!window.confirm(`'${p.name}'을(를) 지울까요?`)) return
    await supabase.from('places').delete().eq('id', p.id); setView(null); reload()
  }
  const addToCalendar = async (p: Place) => {
    if (!toCal?.date) return
    const { error } = await supabase.from('events').insert({
      family_id: family.id, title: p.name, kind: 'plan', start_date: toCal.date, time: toCal.time || null,
      location: [p.name, p.address].filter(Boolean).join(' · '), notes: p.summary,
    })
    if (error) return alert(error.message)
    setToCal(null); alert('일정에 넣었어요.')
  }
  const addToTrip = async (p: Place) => {
    if (!toTrip?.trip_id) return
    const { error } = await supabase.from('trip_items').insert({
      family_id: family.id, trip_id: toTrip.trip_id, kind: 'schedule', day: toTrip.day || null,
      title: p.name, detail: [p.address, p.phone, p.hours].filter(Boolean).join('\n') || null,
    })
    if (error) return alert(error.message)
    setToTrip(null); alert('여행 세부 일정에 넣었어요.')
  }

  return (
    <div>
      <RecordTabs />
      <PageHeader title="📍 갈만한 곳" action={<button onClick={() => setAdd({ step: 'query', query: '', memo: '' })}>+ 장소</button>} />
      <div className="chips place-tabs">
        <button className={`chip ${tab === 'want' ? 'on' : ''}`} onClick={() => { setTab('want'); setGroup('전체'); setCat('전체'); setArea('전체'); setTag('') }}>가볼 곳 {counts.want}</button>
        <button className={`chip ${tab === 'visited' ? 'on' : ''}`} onClick={() => { setTab('visited'); setGroup('전체'); setCat('전체'); setArea('전체'); setTag('') }}>다녀온 곳 {counts.visited}</button>
        {rows.length > 0 && <button className="chip place-mode" onClick={() => (mode === 'map' ? setMode('list') : openMap())}>{mode === 'map' ? '☰ 목록' : '🗺️ 지도로 보기'}</button>}
      </div>
      {groups.length > 0 && (
        <div className="chips place-tabs place-groups">
          <button className={`chip ${group === '전체' ? 'on' : ''}`} onClick={() => { setGroup('전체'); setCat('전체') }}>전체 {byStatus.length}</button>
          {groups.map(([g, n]) => <button key={g} className={`chip ${group === g ? 'on' : ''}`} onClick={() => { setGroup(g); setCat('전체') }}>{CAT_ICON[g]} {g} {n}</button>)}
        </div>
      )}
      {kinds.length > 1 && (
        <div className="chips place-kinds">
          {[['전체', inTab.length] as [string, number], ...kinds].map(([k, n]) => <button key={k} className={`chip ${cat === k ? 'on' : ''}`} onClick={() => setCat(k)}>{k} {n}</button>)}
        </div>
      )}
      {rows.length > 0 && (
        <>
          <div className="place-bar">
            <input className="place-search" placeholder="이름·지역·태그로 찾기" value={text} onChange={(e) => setText(e.target.value)} />
            <button className={`chip ${showFilter || filtered ? 'on' : ''}`} onClick={() => setShowFilter(!showFilter)}>필터{filtered ? ' •' : ''}</button>
          </div>
          {showFilter && (
            <div className="place-filter">
              {areas.length > 1 && <><small className="hint">지역</small><div className="chips place-cats">{[['전체', inTab.length] as [string, number], ...areas].map(([a, n]) => <button key={a} className={`chip ${area === a ? 'on' : ''}`} onClick={() => setArea(a)}>{a} {n}</button>)}</div></>}
              {tags.length > 0 && <><small className="hint">태그</small><div className="chips place-cats">{tags.map(([t, n]) => <button key={t} className={`chip ${tag === t ? 'on' : ''}`} onClick={() => setTag(tag === t ? '' : t)}>#{t} {n}</button>)}</div></>}
              <small className="hint">정렬</small>
              <div className="chips">
                <button className={`chip ${sort === 'recent' ? 'on' : ''}`} onClick={() => setSort('recent')}>최근 추가순</button>
                <button className={`chip ${sort === 'name' ? 'on' : ''}`} onClick={() => setSort('name')}>이름순</button>
                <button className={`chip ${sort === 'near' ? 'on' : ''}`} onClick={sortNear}>📍 가까운 순</button>
              </div>
              {filtered && <button className="ghost place-reset" onClick={resetFilter}>필터 지우기</button>}
            </div>
          )}
          {!showFilter && filtered && <p className="hint">{[area !== '전체' && area, tag && `#${tag}`, text.trim() && `"${text.trim()}"`].filter(Boolean).join(' · ')} · {list.length}곳 <button className="ghost place-reset" onClick={resetFilter}>지우기</button></p>}
        </>
      )}
      {!loading && !rows.length && <Empty>가 보고 싶은 식당, 카페, 아이랑 갈 곳, 여행지를 모아 두세요. 이름만 적으면 "이 장소가 맞나요?" 확인하고, 주소·전화·영업시간·핵심 정보는 자동으로 채워 드려요.</Empty>}
      {rows.length > 0 && !list.length && <Empty>{tab === 'want' ? '조건에 맞는 가볼 곳이 없어요.' : '아직 다녀온 곳이 없어요. 가 본 곳은 "다녀왔어요"를 누르세요.'}</Empty>}
      {locating && <p className="hint">{locating}</p>}
      {mode === 'map' && list.length > 0 && (
        <>
          <Suspense fallback={<p className="hint">지도 불러오는 중…</p>}><PlaceMap places={list} onPick={setView} /></Suspense>
          <p className="hint">핀을 누르면 장소 정보가 열려요. 주황 테두리는 가볼 곳, 파란 테두리는 다녀온 곳이에요.</p>
        </>
      )}
      <div className="place-list" hidden={mode === 'map'}>
        {list.map((p) => (
          <button key={p.id} className="place-card" onClick={() => setView(p)}>
            <span className="place-icon">{CAT_ICON[p.category] ?? '📍'}</span>
            <span className="place-text">
              <b>{p.name}{p.rating ? <small className="place-stars"> {'★'.repeat(p.rating)}</small> : null}</b>
              <small className="hint">{[p.region, kindOf(p), sort === 'near' && here && p.lat != null && p.lng != null ? `${distKm(here, { lat: p.lat, lng: p.lng }).toFixed(1)}km` : ''].filter(Boolean).join(' · ')}</small>
              {p.summary && <small className="place-sum">{p.summary}</small>}
              {p.tags.length > 0 && <span className="place-tags">{p.tags.slice(0, 4).map((t) => <i key={t}>#{t}</i>)}</span>}
            </span>
          </button>
        ))}
      </div>

      {/* ── 추가 흐름 */}
      {add && (add.step === 'query' || add.step === 'searching') && (
        <Modal title="장소 추가" onClose={() => setAdd(null)}>
          <Field label="어디인가요?">
            <input autoFocus value={add.query} disabled={add.step === 'searching'} placeholder="예: 강릉 툇마루, 서울숲, 제주 아쿠아플라넷"
              onChange={(e) => setAdd({ step: 'query', query: e.target.value, memo: add.memo })}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) search(add.query, add.memo) }} />
          </Field>
          <Field label="메모 (선택)">
            <input value={add.memo} disabled={add.step === 'searching'} placeholder="예: 아이랑 주말에, 흑임자 라떼 꼭"
              onChange={(e) => setAdd({ step: 'query', query: add.query, memo: e.target.value })} />
          </Field>
          {add.step === 'query' && add.error && <p className="place-err">{add.error}</p>}
          {add.step === 'searching' && <TaskProgress expected={4} steps={['장소 후보 찾기', '주소·전화 확인', '목록 정리']} />}
          <p className="hint">이름이나 핵심만 적으면 후보를 찾아 보여드려요. 맞는 곳을 고르면 주소·연락처·영업시간·핵심 정보를 채워요.</p>
          <div className="actions">
            {add.step === 'query' && add.error && <button className="secondary" onClick={() => confirm(null, add.memo, add.query)} disabled={!add.query.trim()}>그냥 이 이름으로</button>}
            <button disabled={!add.query.trim() || add.step === 'searching'} onClick={() => search(add.query, add.memo)}>{add.step === 'searching' ? '찾는 중…' : '찾기'}</button>
          </div>
        </Modal>
      )}
      {add?.step === 'pick' && (
        <Modal title="이 장소가 맞나요?" onClose={() => setAdd(null)}>
          {!add.grounded && <p className="place-warn">검색 연결이 안 돼서 AI가 아는 정보로 찾았어요. 주소가 맞는지 꼭 봐 주세요.</p>}
          <div className="place-cands">
            {add.candidates.map((c, i) => (
              <button key={i} className="place-cand" onClick={() => confirm(c, add.memo, add.query)}>
                <span className="place-icon">{CAT_ICON[c.category] ?? '📍'}</span>
                <span className="place-text">
                  <b>{c.name}</b>
                  {c.address && <small>{c.address}</small>}
                  <small className="hint">{[c.summary, c.phone].filter(Boolean).join(' · ')}</small>
                </span>
                <span className="place-yes">맞아요</span>
              </button>
            ))}
          </div>
          <div className="actions">
            <button className="secondary" onClick={() => setAdd({ step: 'query', query: add.query, memo: add.memo })}>다시 찾기</button>
            <button className="secondary" onClick={() => confirm(null, add.memo, add.query)}>목록에 없어요, 이 이름으로</button>
          </div>
        </Modal>
      )}
      {add?.step === 'filling' && (
        <Modal title="정보 채우는 중" onClose={() => {}}>
          <TaskProgress title={`🔎 ${add.name}`} expected={25} steps={DETAIL_STEPS} />
          <div className="actions"><button className="secondary" onClick={() => { run.current++; setEdit(add.base); setAdd(null) }}>그만하고 찾은 내용만 넣기</button></div>
        </Modal>
      )}
      {busy && (
        <Modal title="정보 새로 찾는 중" onClose={() => {}}>
          <TaskProgress title={`🔎 ${busy.name}`} expected={25} steps={DETAIL_STEPS} />
          <div className="actions"><button className="secondary" onClick={() => { run.current++; setBusy(null) }}>그만두기</button></div>
        </Modal>
      )}

      {/* ── 확인·수정 */}
      {edit && (
        <Modal title={edit.id ? '장소 수정' : '내용 확인 후 저장'} onClose={() => setEdit(null)}>
          {edit.grounded === false && <p className="place-warn">구글 검색 연결 없이 AI가 알고 있는 정보로 채웠어요. 전화·영업시간은 틀릴 수 있으니 확인해 주세요.</p>}
          {!edit.id && edit.grounded !== false && edit.info_checked_at && <p className="hint">찾은 내용을 채웠어요. 틀린 곳은 고친 뒤 저장하세요.</p>}
          <Field label="이름"><input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
          <Field label="종류"><div className="chips">{PLACE_CATS.map((c) => <button type="button" key={c} className={`chip ${edit.category === c ? 'on' : ''}`} onClick={() => setEdit({ ...edit, category: c, kind: c !== edit.category && Object.values(PLACE_KINDS).flat().includes(edit.kind) ? '' : edit.kind })}>{CAT_ICON[c]} {c}</button>)}</div></Field>
          <Field label="세부 종류">
            {PLACE_KINDS[edit.category] && <div className="chips">{PLACE_KINDS[edit.category].map((k) => <button type="button" key={k} className={`chip ${edit.kind === k ? 'on' : ''}`} onClick={() => setEdit({ ...edit, kind: edit.kind === k ? '' : k })}>{k}</button>)}</div>}
            <input value={edit.kind} placeholder="목록에 없으면 직접 (예: 수족관)" onChange={(e) => setEdit({ ...edit, kind: e.target.value })} />
          </Field>
          <div className="row">
            <Field label="지역"><input value={edit.region} placeholder="예: 강릉 초당동" onChange={(e) => setEdit({ ...edit, region: e.target.value })} /></Field>
            <Field label="전화"><input value={edit.phone} inputMode="tel" onChange={(e) => setEdit({ ...edit, phone: e.target.value })} /></Field>
          </div>
          <Field label="주소"><input value={edit.address} onChange={(e) => setEdit({ ...edit, address: e.target.value })} /></Field>
          <Field label="영업시간·휴무"><input value={edit.hours} onChange={(e) => setEdit({ ...edit, hours: e.target.value })} /></Field>
          <Field label="소개"><textarea value={edit.summary} onChange={(e) => setEdit({ ...edit, summary: e.target.value })} /></Field>
          <Field label="핵심 정보 (한 줄에 하나)"><textarea value={edit.highlights} placeholder="대표 메뉴·가격대, 볼거리·입장료 등" onChange={(e) => setEdit({ ...edit, highlights: e.target.value })} /></Field>
          <Field label="알아둘 점"><textarea value={edit.tips} placeholder="주차, 예약, 웨이팅, 아이 동반 등" onChange={(e) => setEdit({ ...edit, tips: e.target.value })} /></Field>
          <Field label="태그 (쉼표로 구분)"><input value={edit.tags} placeholder="아이랑, 주차가능" onChange={(e) => setEdit({ ...edit, tags: e.target.value })} /></Field>
          <Field label="홈페이지·SNS"><input value={edit.website} inputMode="url" onChange={(e) => setEdit({ ...edit, website: e.target.value })} /></Field>
          <Field label="우리 메모"><textarea value={edit.memo} onChange={(e) => setEdit({ ...edit, memo: e.target.value })} /></Field>
          <div className="actions"><button disabled={!edit.name.trim()} onClick={save}>저장</button></div>
        </Modal>
      )}

      {/* ── 자세히 보기 */}
      {view && !edit && (
        <Modal title={`${CAT_ICON[view.category] ?? '📍'} ${view.name}`} onClose={() => { setView(null); setToCal(null); setToTrip(null) }}>
          <div className="place-view">
            {view.summary && <p>{view.summary}</p>}
            <dl>
              <dt>종류</dt><dd>{view.category}{view.kind ? ` › ${view.kind}` : ''}</dd>
              {view.address && <><dt>주소</dt><dd>{view.address}</dd></>}
              {view.phone && <><dt>전화</dt><dd><a href={`tel:${view.phone.replace(/[^0-9+]/g, '')}`}>{view.phone}</a></dd></>}
              {view.hours && <><dt>영업</dt><dd>{view.hours}</dd></>}
              {view.website && <><dt>홈페이지</dt><dd><a href={view.website} target="_blank" rel="noreferrer">{view.website.replace(/^https?:\/\//, '').slice(0, 40)}</a></dd></>}
            </dl>
            <div className="place-links">
              <a className="chip" href={naverMap(view)} target="_blank" rel="noreferrer">네이버지도</a>
              <a className="chip" href={kakaoMap(view)} target="_blank" rel="noreferrer">카카오맵</a>
            </div>
            {view.highlights.length > 0 && <><h3>핵심 정보</h3><ul>{view.highlights.map((h, i) => <li key={i}>{h}</li>)}</ul></>}
            {view.tips && <><h3>알아둘 점</h3><p>{view.tips}</p></>}
            {view.memo && <><h3>우리 메모</h3><p>{view.memo}</p></>}
            {view.tags.length > 0 && <p className="place-tags">{view.tags.map((t) => <i key={t}>#{t}</i>)}</p>}
            {view.status === 'visited' && (
              <div className="place-rate">
                <span>다녀옴{view.visited_on ? ` ${view.visited_on}` : ''}</span>
                <span>{[1, 2, 3, 4, 5].map((n) => <button key={n} className="ghost" onClick={() => setStatus(view, { rating: n })}>{(view.rating ?? 0) >= n ? '★' : '☆'}</button>)}</span>
              </div>
            )}
            {view.sources.length > 0 && <p className="hint place-src">출처: {view.sources.map((s, i) => <a key={i} href={s.url} target="_blank" rel="noreferrer">{s.title || '링크'}</a>)}</p>}
            {view.info_checked_at && <p className="hint">정보 확인 {view.info_checked_at.slice(0, 10)} · 바뀌었을 수 있어요</p>}
          </div>

          {toCal && (
            <div className="card-ask">
              <b>일정에 넣기</b>
              <div className="row">
                <Field label="날짜"><input type="date" value={toCal.date} onChange={(e) => setToCal({ ...toCal, date: e.target.value })} /></Field>
                <Field label="시간"><input type="time" value={toCal.time} onChange={(e) => setToCal({ ...toCal, time: e.target.value })} /></Field>
              </div>
              <div className="actions"><button className="ghost" onClick={() => setToCal(null)}>취소</button><button onClick={() => addToCalendar(view)}>넣기</button></div>
            </div>
          )}
          {toTrip && (
            <div className="card-ask">
              <b>여행 세부 일정에 넣기</b>
              {trips.rows.length ? (
                <>
                  <Field label="여행"><select value={toTrip.trip_id} onChange={(e) => setToTrip({ trip_id: e.target.value, day: trips.rows.find((t) => t.id === e.target.value)?.start_date ?? '' })}>
                    {trips.rows.map((t) => <option key={t.id} value={t.id}>{t.title}{t.start_date ? ` (${t.start_date})` : ''}</option>)}
                  </select></Field>
                  <Field label="날짜"><input type="date" value={toTrip.day} onChange={(e) => setToTrip({ ...toTrip, day: e.target.value })} /></Field>
                  <div className="actions"><button className="ghost" onClick={() => setToTrip(null)}>취소</button><button onClick={() => addToTrip(view)}>넣기</button></div>
                </>
              ) : <p className="hint">아직 여행이 없어요. 일정 탭에서 종류를 '여행'으로 만들어 주세요.</p>}
            </div>
          )}

          <div className="place-actions">
            {view.status === 'want'
              ? <button onClick={() => setStatus(view, { status: 'visited', visited_on: today() })}>다녀왔어요</button>
              : <button className="secondary" onClick={() => setStatus(view, { status: 'want', visited_on: null, rating: null })}>가볼 곳으로</button>}
            <button className="secondary" onClick={() => { setToTrip(null); setToCal({ date: today(), time: '' }) }}>일정에 넣기</button>
            <button className="secondary" onClick={() => { setToCal(null); const t = trips.rows[0]; setToTrip({ trip_id: t?.id ?? '', day: t?.start_date ?? '' }) }}>여행에 넣기</button>
            <button className="secondary" onClick={() => refresh(view)}>정보 새로 찾기</button>
            <button className="secondary" onClick={() => setEdit(fromPlace(view))}>수정</button>
            <button className="danger" onClick={() => remove(view)}>삭제</button>
          </div>
        </Modal>
      )}
    </div>
  )
}
