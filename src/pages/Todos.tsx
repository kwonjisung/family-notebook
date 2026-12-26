/**
 * 우리집 › 할일 (/todo): 집안 할일 체크리스트. 가족이 같이 보고 체크.
 * - 마감일·담당·반복(매일/매주/매월/매년). 반복 할일은 완료하면 다음 회차가 새로 생김
 * - 장바구니 메모 앱 연동: 사람마다 "음성·단축어용 추가 주소"를 넣어 두면, 여기서 추가한 할일이 그 앱 할일에도 들어감 (추가만, 한 방향)
 */
import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useApp, useFamily, useRows } from '../lib/app'
import { today } from '../lib/dates'
import type { Person } from '../lib/types'
import { Field, Modal, PageHeader } from '../components/ui'
import TodoTabs from '../components/TodoTabs'

export type Repeat = 'none' | 'daily' | 'weekly' | 'monthly' | 'yearly'
export type Todo = {
  id: string; family_id: string; title: string; notes: string | null; due_date: string | null; assignee: string | null
  repeat: Repeat; done: boolean; done_at: string | null; ext_sent: boolean; created_at: string
}
const REPEAT_LABEL: Record<Repeat, string> = { none: '반복 안 함', daily: '매일', weekly: '매주', monthly: '매월', yearly: '매년' }
const WD = '일월화수목금토'

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const parse = (s: string) => new Date(s + 'T00:00:00')

/** 다음 회차 날짜 (오늘보다 뒤가 될 때까지) */
export function nextDue(due: string | null, r: Repeat) {
  let d = due ? parse(due) : parse(today())
  const t = parse(today())
  const step = () => {
    if (r === 'daily') d.setDate(d.getDate() + 1)
    else if (r === 'weekly') d.setDate(d.getDate() + 7)
    else if (r === 'monthly') { const day = d.getDate(); d = new Date(d.getFullYear(), d.getMonth() + 1, 1); d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate())) }
    else if (r === 'yearly') d.setFullYear(d.getFullYear() + 1)
  }
  step()
  while (d <= t) step()
  return ymd(d)
}

export function dueBadge(due: string | null) {
  if (!due) return { label: '', cls: '' }
  const diff = Math.round((parse(due).getTime() - parse(today()).getTime()) / 86400000)
  const d = parse(due)
  const md = `${d.getMonth() + 1}/${d.getDate()}(${WD[d.getDay()]})`
  if (diff < 0) return { label: `${-diff}일 지남`, cls: 'over' }
  if (diff === 0) return { label: '오늘', cls: 'today' }
  if (diff === 1) return { label: '내일', cls: 'soon' }
  return { label: md, cls: diff <= 3 ? 'soon' : '' }
}

/** 장바구니 앱이 알아듣는 글: "매주 월 분리수거", "12/20 보일러 점검" */
function remoteText(t: { title: string; due_date: string | null; repeat: Repeat }) {
  const title = t.title.replace(/[,，]/g, ' ').replace(/\s+그리고\s+/g, ' ').trim()
  if (t.due_date) {
    const d = parse(t.due_date)
    if (t.repeat === 'daily') return `매일 ${title}`
    if (t.repeat === 'weekly') return `매주 ${WD[d.getDay()]} ${title}`
    if (t.repeat === 'monthly') return `매월 ${d.getDate()}일 ${title}`
    return `${d.getMonth() + 1}/${d.getDate()} ${title}`
  }
  return t.repeat === 'daily' ? `매일 ${title}` : title
}

/** 붙여넣은 추가 주소에서 사이트와 열쇠만 꺼냄 */
export function parseAddUrl(raw: string) {
  try {
    const u = new URL(raw.trim().replace(/#k=/, '?k='))
    const k = u.searchParams.get('k') ?? ''
    if (!/^[A-Za-z0-9_-]{24,64}$/.test(k)) return null
    return `${u.origin}/api/add?k=${k}`
  } catch { return null }
}

async function sendRemote(url: string, text: string) {
  // text/plain: CORS 사전 확인(preflight) 없이 보내려고. 받는 쪽은 본문을 JSON으로 읽음
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'text/plain' }, body: JSON.stringify({ text, list: 'todo' }) })
  const j = await r.json().catch(() => ({}))
  if (!r.ok || !j.ok) throw new Error(j.error === 'not_found' || j.error === 'bad_key' ? '추가 주소가 맞지 않아요' : `보내기 실패 (${r.status})`)
}

type Draft = { id?: string; title: string; notes: string; due_date: string; assignee: string; repeat: Repeat; toRemote: boolean }

export default function Todos() {
  const family = useFamily()
  const { members } = useApp()
  const { rows, reload } = useRows<Todo>('todos', { order: 'created_at', ascending: false })
  const people = useRows<Person>('people').rows
  const [edit, setEdit] = useState<Draft | null>(null)
  const [quick, setQuick] = useState('')
  const [who, setWho] = useState('전체')
  const [showDone, setShowDone] = useState(false)
  const [link, setLink] = useState<string | null>(null)
  const [linkOpen, setLinkOpen] = useState(false)
  const [toast, setToast] = useState('')

  useEffect(() => {
    supabase.from('user_links').select('todo_add_url').maybeSingle().then(({ data }) => setLink(data?.todo_add_url ?? null))
  }, [])
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(''), 3500); return () => clearTimeout(t) }, [toast])

  const names = useMemo(() => {
    const s = new Set<string>([...people.map((p) => p.name), ...members.map((m) => m.display_name).filter(Boolean) as string[]])
    return [...s]
  }, [people, members])

  const view = rows.filter((r) => who === '전체' || r.assignee === who || (who === '공동' && !r.assignee))
  const open = view.filter((r) => !r.done).sort((a, b) => (a.due_date ?? '9999').localeCompare(b.due_date ?? '9999'))
  const done = view.filter((r) => r.done).sort((a, b) => (b.done_at ?? '').localeCompare(a.done_at ?? ''))
  const weekAgo = Date.now() - 7 * 86400000
  const recentDone = done.filter((r) => !r.done_at || new Date(r.done_at).getTime() > weekAgo)

  const pushRemote = async (t: Todo) => {
    if (!link) return
    try {
      await sendRemote(link, remoteText(t))
      await supabase.from('todos').update({ ext_sent: true }).eq('id', t.id)
      setToast('📱 장바구니 앱 할일에도 넣었어요')
    } catch (e) { setToast(`장바구니 앱으로 못 보냈어요: ${(e as Error).message}`) }
  }

  const insert = async (d: Omit<Draft, 'id'>) => {
    const { data, error } = await supabase.from('todos').insert({
      family_id: family.id, title: d.title.trim(), notes: d.notes || null, due_date: d.due_date || null,
      assignee: d.assignee || null, repeat: d.repeat,
    }).select().single()
    if (error) { alert(error.message); return }
    reload()
    if (d.toRemote) pushRemote(data as Todo)
  }

  const addQuick = async () => {
    if (!quick.trim()) return
    await insert({ title: quick, notes: '', due_date: '', assignee: who !== '전체' && who !== '공동' ? who : '', repeat: 'none', toRemote: !!link })
    setQuick('')
  }

  const save = async () => {
    if (!edit || !edit.title.trim()) return
    if (edit.id) {
      const { error } = await supabase.from('todos').update({
        title: edit.title.trim(), notes: edit.notes || null, due_date: edit.due_date || null, assignee: edit.assignee || null, repeat: edit.repeat,
      }).eq('id', edit.id)
      if (error) return alert(error.message)
      reload()
    } else await insert(edit)
    setEdit(null)
  }

  const toggle = async (t: Todo) => {
    const nowDone = !t.done
    await supabase.from('todos').update({ done: nowDone, done_at: nowDone ? new Date().toISOString() : null, done_by: nowDone ? (await supabase.auth.getUser()).data.user?.id : null }).eq('id', t.id)
    if (nowDone && t.repeat !== 'none') {
      const next = nextDue(t.due_date, t.repeat)
      await supabase.from('todos').insert({ family_id: family.id, title: t.title, notes: t.notes, due_date: next, assignee: t.assignee, repeat: t.repeat, ext_sent: t.ext_sent })
      setToast(`↻ 다음: ${dueBadge(next).label} ${t.title}`)
    }
    reload()
  }

  const remove = async (t: Todo) => {
    if (!confirm(`"${t.title}"을(를) 지울까요?`)) return
    await supabase.from('todos').delete().eq('id', t.id); setEdit(null); reload()
  }

  const counts = (n: string) => rows.filter((r) => !r.done && (n === '전체' || r.assignee === n || (n === '공동' && !r.assignee))).length

  return (
    <div className="todos">
      <TodoTabs />
      <PageHeader title="✅ 할일" action={<button className="ghost" onClick={() => setLinkOpen(true)}>{link ? '📱 앱 연결됨' : '📱 앱 연결'}</button>} />

      <div className="todo-add card">
        <input value={quick} placeholder="할 일 입력 (예: 분리수거, 보일러 필터 교체)" enterKeyHint="done"
          onChange={(e) => setQuick(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) addQuick() }} />
        <button onClick={addQuick} disabled={!quick.trim()}>추가</button>
        <button className="ghost" onClick={() => setEdit({ title: quick, notes: '', due_date: today(), assignee: who !== '전체' && who !== '공동' ? who : '', repeat: 'none', toRemote: !!link })}>자세히</button>
      </div>

      <div className="chips todo-who">
        {['전체', ...names, '공동'].map((n) => (
          <button key={n} className={`chip ${who === n ? 'on' : ''}`} onClick={() => setWho(n)}>{n}{counts(n) ? ` ${counts(n)}` : ''}</button>
        ))}
      </div>

      <div className="card">
        <h3 className="home-title">할 일 <small className="hint">{open.length}</small></h3>
        {!open.length && <p className="hint">남은 할 일이 없어요 🎉</p>}
        <ul className="todo-list">
          {open.map((t) => <TodoItem key={t.id} t={t} onToggle={toggle} onOpen={() => setEdit({ id: t.id, title: t.title, notes: t.notes ?? '', due_date: t.due_date ?? '', assignee: t.assignee ?? '', repeat: t.repeat, toRemote: false })} />)}
        </ul>
      </div>

      {done.length > 0 && (
        <div className="card">
          <button className="todo-done-head" onClick={() => setShowDone(!showDone)}>
            <span>{showDone ? '▾' : '▸'} 완료 {recentDone.length}</span><small className="hint">최근 7일 · 전체 {done.length}</small>
          </button>
          {showDone && <ul className="todo-list">{recentDone.map((t) => <TodoItem key={t.id} t={t} onToggle={toggle} onOpen={() => remove(t)} />)}</ul>}
        </div>
      )}

      {toast && <div className="todo-toast">{toast}</div>}

      {edit && (
        <Modal title={edit.id ? '할일 수정' : '새 할일'} onClose={() => setEdit(null)}>
          <Field label="할 일"><input value={edit.title} autoFocus onChange={(e) => setEdit({ ...edit, title: e.target.value })} /></Field>
          <div className="row">
            <Field label="마감일"><input type="date" value={edit.due_date} onChange={(e) => setEdit({ ...edit, due_date: e.target.value })} /></Field>
            <Field label="반복"><select value={edit.repeat} onChange={(e) => setEdit({ ...edit, repeat: e.target.value as Repeat, due_date: edit.due_date || today() })}>
              {(Object.keys(REPEAT_LABEL) as Repeat[]).map((r) => <option key={r} value={r}>{REPEAT_LABEL[r]}{r === 'weekly' && edit.due_date ? ` (${WD[parse(edit.due_date).getDay()]}요일)` : r === 'monthly' && edit.due_date ? ` (${parse(edit.due_date).getDate()}일)` : ''}</option>)}
            </select></Field>
          </div>
          <Field label="담당">
            <div className="chips">
              {['', ...names].map((n) => <button type="button" key={n || '공동'} className={`chip ${edit.assignee === n ? 'on' : ''}`} onClick={() => setEdit({ ...edit, assignee: n })}>{n || '공동'}</button>)}
            </div>
          </Field>
          <Field label="메모"><textarea rows={3} value={edit.notes} onChange={(e) => setEdit({ ...edit, notes: e.target.value })} /></Field>
          {!edit.id && link && <label className="check"><input type="checkbox" checked={edit.toRemote} onChange={(e) => setEdit({ ...edit, toRemote: e.target.checked })} /> 📱 장바구니 앱 할일에도 넣기</label>}
          <div className="actions">
            {edit.id && <button className="danger" onClick={() => remove(rows.find((r) => r.id === edit.id)!)}>삭제</button>}
            <button disabled={!edit.title.trim()} onClick={save}>저장</button>
          </div>
        </Modal>
      )}

      {linkOpen && <LinkModal current={link} onClose={(v) => { setLinkOpen(false); if (v !== undefined) setLink(v) }} />}
    </div>
  )
}

function TodoItem({ t, onToggle, onOpen }: { t: Todo; onToggle: (t: Todo) => void; onOpen: () => void }) {
  const b = dueBadge(t.due_date)
  return (
    <li className={`todo-item ${t.done ? 'done' : ''}`}>
      <button className="todo-check" aria-label={t.done ? '완료 취소' : '완료'} onClick={() => onToggle(t)}>{t.done ? '✓' : ''}</button>
      <button className="todo-body" onClick={onOpen}>
        <span className="todo-title">{t.title}</span>
        <span className="todo-meta">
          {t.assignee && <span className="chip small">{t.assignee}</span>}
          {t.repeat !== 'none' && <span className="todo-rep">↻ {REPEAT_LABEL[t.repeat]}</span>}
          {t.ext_sent && <span className="hint" title="장바구니 앱에도 있음">📱</span>}
          {t.done && t.done_at ? <span className="hint">{new Date(t.done_at).getMonth() + 1}/{new Date(t.done_at).getDate()} 완료</span>
            : b.label && <span className={`todo-due ${b.cls}`}>{b.label}</span>}
        </span>
      </button>
    </li>
  )
}

function LinkModal({ current, onClose }: { current: string | null; onClose: (v?: string | null) => void }) {
  const [v, setV] = useState(current ?? '')
  const [msg, setMsg] = useState('')
  const save = async () => {
    const url = v.trim() ? parseAddUrl(v) : null
    if (v.trim() && !url) return setMsg('주소에서 열쇠(k=…)를 찾지 못했어요. 장바구니 앱에서 복사한 주소를 그대로 붙여넣어 주세요.')
    const uid = (await supabase.auth.getUser()).data.user?.id
    const { error } = await supabase.from('user_links').upsert({ user_id: uid, todo_add_url: url, updated_at: new Date().toISOString() })
    if (error) return setMsg(error.message)
    onClose(url)
  }
  const test = async () => {
    const url = parseAddUrl(v)
    if (!url) return setMsg('주소에서 열쇠(k=…)를 찾지 못했어요.')
    setMsg('보내는 중…')
    try { await sendRemote(url, '가족수첩 연결 확인 (지워도 돼요)'); setMsg('✅ 보냈어요. 장바구니 앱 할일에 "가족수첩 연결 확인"이 들어왔는지 보세요.') }
    catch (e) { setMsg(`❌ ${(e as Error).message}`) }
  }
  return (
    <Modal title="📱 장바구니 앱 연결" onClose={() => onClose()}>
      <p className="hint">장바구니 메모 앱에서 오른쪽 위 버전 표시 → 내 계정 → "음성·단축어용 추가 주소"를 복사해 붙여넣으세요. 로그인 안 했다면 "다른 기기 연결" 링크도 돼요.</p>
      <p className="hint">연결하면 여기서 추가한 할일이 그 앱 할일 목록에도 들어가요. 그 앱에서 추가한 것을 이쪽으로 가져오거나, 완료 체크를 맞추지는 않아요. 이 주소는 내 계정에만 저장돼요.</p>
      <Field label="추가 주소"><input value={v} onChange={(e) => setV(e.target.value)} placeholder="https://jstodoshop.netlify.app/api/add?k=…" /></Field>
      {msg && <p className="hint">{msg}</p>}
      <div className="actions">
        {current && <button className="danger" onClick={() => { setV(''); }}>연결 끊기</button>}
        <button className="secondary" disabled={!v.trim()} onClick={test}>시험으로 보내기</button>
        <button onClick={save}>저장</button>
      </div>
    </Modal>
  )
}
