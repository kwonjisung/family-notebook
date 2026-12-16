/**
 * 쏙: 문서·사진을 바로 찍어 기록에 넣는 빠른 저장 화면 (/ssok)
 * - 가족수첩 아래 탭 없이 따로 열림. 홈 화면에 '쏙' 아이콘으로 따로 추가할 수 있음 (public/ssok.webmanifest)
 * - 화질: 긴 변 3000px, 92% (lib/image.ts SSOK_MAX). photo_refs.source = 'ssok'
 */
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useFamily, useRows } from '../lib/app'
import { fmt, today } from '../lib/dates'
import { extOf, makeSsokVersions } from '../lib/image'
import { analyzeDocs } from '../lib/analyze'
import type { Entry } from '../lib/types'

type Page = { key: string; blob: Blob; url: string; refId?: string; full?: string; thumb?: string; size?: number; state: 'up' | 'ok' | 'err' }
type Mode = 'doc' | 'photo'
type Dest = 'new' | 'append'

const mb = (n: number) => (n / 1024 / 1024).toFixed(1)

/** 쏙 화면에 있는 동안 홈 화면 추가 시 '쏙' 이름·아이콘으로 저장되게 바꿈 */
function useSsokIdentity() {
  useEffect(() => {
    const prevTitle = document.title
    const set = (sel: string, make: () => HTMLElement, attr: string, val: string) => {
      let el = document.head.querySelector<HTMLElement>(sel)
      if (!el) { el = make(); document.head.appendChild(el) }
      const prev = el.getAttribute(attr)
      el.setAttribute(attr, val)
      return () => { if (prev == null) el!.removeAttribute(attr); else el!.setAttribute(attr, prev) }
    }
    const link = (rel: string) => () => { const l = document.createElement('link'); l.rel = rel; return l }
    const meta = (name: string) => () => { const m = document.createElement('meta'); m.setAttribute('name', name); return m }
    const undo = [
      set('link[rel="manifest"]', link('manifest'), 'href', '/ssok.webmanifest'),
      set('link[rel="apple-touch-icon"]', link('apple-touch-icon'), 'href', '/icon-ssok-192.png'),
      set('meta[name="apple-mobile-web-app-title"]', meta('apple-mobile-web-app-title'), 'content', '쏙'),
      set('meta[name="apple-mobile-web-app-capable"]', meta('apple-mobile-web-app-capable'), 'content', 'yes'),
    ]
    document.title = '쏙'
    return () => { document.title = prevTitle; undo.forEach((u) => u()) }
  }, [])
}

export default function Ssok() {
  useSsokIdentity()
  const family = useFamily()
  const entries = useRows<Entry>('entries', { order: 'date' })
  const [screen, setScreen] = useState<'home' | 'camera' | 'review'>('home')
  const [mode, setMode] = useState<Mode>('doc')
  const [pages, setPages] = useState<Page[]>([])
  const [done, setDone] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  const addBlobs = (blobs: Blob[]) => {
    if (!blobs.length) return
    setPages((p) => [...p, ...blobs.map((b) => ({ key: crypto.randomUUID(), blob: b, url: URL.createObjectURL(b), state: 'up' as const }))])
  }

  const reset = () => { pages.forEach((p) => URL.revokeObjectURL(p.url)); setPages([]); setScreen('home') }

  const recent = entries.rows.slice(0, 4)

  return (
    <div className="ssok">
      <input ref={fileRef} type="file" accept="image/*" multiple hidden
        onChange={(e) => { addBlobs([...(e.target.files ?? [])]); e.target.value = ''; setScreen('review') }} />

      {screen === 'home' && (
        <div className="ssok-home">
          <header className="ssok-top">
            <div className="ssok-logo">쏙</div>
            <div><b>쏙</b><small className="hint">{family.name} 기록에 바로 넣기</small></div>
            <Link to="/" className="ssok-app">가족수첩 ›</Link>
          </header>
          {done && <div className="card ssok-done">✅ {done}</div>}
          <button className="ssok-big" onClick={() => { setDone(''); setScreen('camera') }}>
            <span className="ssok-big-icon">📸</span>
            <b>문서·사진 찍기</b>
            <small>여러 장 연속으로 찍을 수 있어요</small>
          </button>
          <div className="ssok-two">
            <button className="secondary" onClick={() => { setDone(''); fileRef.current?.click() }}>🖼️ 사진 고르기</button>
            <button className="secondary" onClick={() => { setDone(''); setScreen('review') }}>✏️ 메모만 쓰기</button>
          </div>
          <h3 className="home-title">최근 넣은 기록</h3>
          <div className="card hub">
            {!recent.length && <p className="hint">아직 기록이 없어요.</p>}
            {recent.map((e) => (
              <Link key={e.id} to="/journal" className="hub-item">
                <span className="hub-icon">{e.photo_ids.length ? '📄' : '📝'}</span>
                <span className="hub-text"><b>{e.title}</b><small className="hint">{fmt(e.date)}{e.photo_ids.length ? ` · 사진 ${e.photo_ids.length}장` : ''}</small></span>
                <span className="hint">›</span>
              </Link>
            ))}
          </div>
          <p className="hint ssok-tip">홈 화면에 추가하면 '쏙' 아이콘으로 바로 열 수 있어요. (iPhone: 공유 → 홈 화면에 추가)</p>
        </div>
      )}

      {screen === 'camera' && (
        <Camera mode={mode} setMode={setMode} count={pages.length} thumbs={pages.map((p) => p.url)}
          onShot={(b) => addBlobs([b])}
          onFallback={() => fileRef.current?.click()}
          onDone={() => setScreen(pages.length ? 'review' : 'home')} />
      )}

      {screen === 'review' && (
        <Review family={family.id} mode={mode} setMode={setMode} pages={pages} setPages={setPages}
          entries={entries.rows}
          onMore={() => setScreen('camera')}
          onCancel={reset}
          onSaved={(msg) => { setDone(msg); entries.reload(); pages.forEach((p) => URL.revokeObjectURL(p.url)); setPages([]); setScreen('home') }} />
      )}
    </div>
  )
}

function Camera({ mode, setMode, count, thumbs, onShot, onDone, onFallback }: {
  mode: Mode; setMode: (m: Mode) => void; count: number; thumbs: string[]
  onShot: (b: Blob) => void; onDone: () => void; onFallback: () => void
}) {
  const video = useRef<HTMLVideoElement>(null)
  const stream = useRef<MediaStream | null>(null)
  const [err, setErr] = useState('')
  const [flash, setFlash] = useState(false)

  useEffect(() => {
    let stop = false
    navigator.mediaDevices?.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 3840 }, height: { ideal: 2160 } }, audio: false })
      .then((s) => {
        if (stop) { s.getTracks().forEach((t) => t.stop()); return }
        stream.current = s
        if (video.current) { video.current.srcObject = s; video.current.play().catch(() => {}) }
      })
      .catch((e) => setErr(e?.name === 'NotAllowedError' ? '카메라 권한이 꺼져 있어요.' : '이 기기에서는 화면 안 카메라를 쓸 수 없어요.'))
    if (!navigator.mediaDevices) setErr('이 브라우저에서는 화면 안 카메라를 쓸 수 없어요.')
    return () => { stop = true; stream.current?.getTracks().forEach((t) => t.stop()) }
  }, [])

  const shoot = async () => {
    const track = stream.current?.getVideoTracks()[0]
    const v = video.current
    if (!track || !v) return
    setFlash(true); setTimeout(() => setFlash(false), 150)
    try {
      // 지원하면 카메라 최대 해상도로 촬영 (안드로이드 크롬)
      const IC = (window as unknown as { ImageCapture?: new (t: MediaStreamTrack) => { takePhoto: () => Promise<Blob> } }).ImageCapture
      if (IC) { onShot(await new IC(track).takePhoto()); return }
    } catch { /* 아래 방법으로 */ }
    const c = document.createElement('canvas')
    c.width = v.videoWidth; c.height = v.videoHeight
    c.getContext('2d')!.drawImage(v, 0, 0)
    c.toBlob((b) => b && onShot(b), 'image/jpeg', 0.95)
  }

  return (
    <div className="ssok-cam">
      <div className="ssok-cam-top">
        <button className="ghost" onClick={onDone}>✕</button>
        <div className="seg">
          <button className={mode === 'doc' ? 'on' : ''} onClick={() => setMode('doc')}>문서</button>
          <button className={mode === 'photo' ? 'on' : ''} onClick={() => setMode('photo')}>사진</button>
        </div>
        <span className="hint">{count}장</span>
      </div>
      <div className="ssok-view">
        {err ? (
          <div className="ssok-err">
            <p>{err}</p>
            <button onClick={onFallback}>📷 기본 카메라로 찍기</button>
          </div>
        ) : <video ref={video} playsInline muted />}
        {mode === 'doc' && !err && <div className="ssok-frame" />}
        {flash && <div className="ssok-flash" />}
      </div>
      <div className="ssok-cam-bottom">
        <div className="ssok-last">{thumbs.length ? <img src={thumbs[thumbs.length - 1]} alt="" /> : null}</div>
        <button className="ssok-shutter" aria-label="찍기" disabled={!!err} onClick={shoot} />
        <button className="ssok-donebtn" disabled={!count} onClick={onDone}>완료{count ? ` (${count})` : ''}</button>
      </div>
      <p className="hint center-text">{mode === 'doc' ? '문서를 테두리 안에 맞춰 찍으면 내용을 자동으로 정리해요' : '사진은 그대로 고화질로 저장해요'}</p>
    </div>
  )
}

function Review({ family, mode, setMode, pages, setPages, entries, onMore, onCancel, onSaved }: {
  family: string; mode: Mode; setMode: (m: Mode) => void
  pages: Page[]; setPages: React.Dispatch<React.SetStateAction<Page[]>>
  entries: Entry[]; onMore: () => void; onCancel: () => void; onSaved: (msg: string) => void
}) {
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [date, setDate] = useState(today())
  const [tags, setTags] = useState('')
  const [dest, setDest] = useState<Dest>('new')
  const [target, setTarget] = useState('')
  const [withEvent, setWithEvent] = useState(false)
  const [ai, setAi] = useState('')
  const [busy, setBusy] = useState(false)
  const analyzed = useRef(new Set<string>())
  const started = useRef(new Set<string>())

  // 화면에 들어오면 한 장씩 바로 올림 (자동 정리에 필요)
  useEffect(() => {
    for (const p of pages) {
      if (started.current.has(p.key)) continue
      started.current.add(p.key)
      ;(async () => {
        try {
          const v = await makeSsokVersions(p.blob)
          const base = `${family}/${crypto.randomUUID()}`
          const full = `${base}.${extOf(v.view)}`, thumb = `${base}.${extOf(v.thumb)}`
          const a = await supabase.storage.from('photos').upload(full, v.view, { contentType: v.view.type })
          if (a.error) throw a.error
          const b = await supabase.storage.from('thumbs').upload(thumb, v.thumb, { contentType: v.thumb.type })
          if (b.error) throw b.error
          const { data, error } = await supabase.from('photo_refs').insert({
            family_id: family, source: 'ssok', google_media_id: null, taken_at: new Date().toISOString(),
            filename: (p.blob as File).name ?? `ssok-${Date.now()}.${extOf(v.view)}`, mime_type: v.view.type,
            width: v.width, height: v.height, thumb_path: thumb, full_path: full,
          }).select('id').single()
          if (error) throw error
          setPages((ps) => ps.map((x) => x.key === p.key ? { ...x, refId: data.id, full, thumb, size: v.view.size + v.thumb.size, state: 'ok' } : x))
        } catch (e) {
          console.error(e)
          setPages((ps) => ps.map((x) => x.key === p.key ? { ...x, state: 'err' } : x))
        }
      })()
    }
  }, [pages, family, setPages])

  const uploading = pages.some((p) => p.state === 'up')
  const ready = pages.filter((p) => p.state === 'ok')

  const runAi = async (ids: string[]) => {
    if (!ids.length) return
    ids.forEach((i) => analyzed.current.add(i))
    setAi('📄 문서 내용을 읽는 중… (10~20초)')
    try {
      const r = await analyzeDocs(ids)
      if (!r.is_document) { setAi('문서가 아닌 사진이라 자동 정리는 건너뛰었어요.'); return }
      setTitle((t) => t || r.title)
      setBody((b) => (b ? `${b}\n\n${r.body}` : r.body))
      setTags((t) => [...new Set([...t.split(/[,#\s]+/).filter(Boolean), ...r.tags])].join(', '))
      if (/^\d{4}-\d{2}-\d{2}$/.test(r.date)) setDate(r.date)
      setAi('✨ 자동으로 정리했어요. 확인하고 고칠 부분만 고치세요.')
    } catch (e) {
      setAi(`자동 정리 실패: ${(e as Error).message}`)
    }
  }

  // 문서 모드: 다 올라가면 새로 올린 장만 자동 정리
  useEffect(() => {
    if (mode !== 'doc' || uploading) return
    const fresh = ready.map((p) => p.refId!).filter((id) => !analyzed.current.has(id))
    if (fresh.length) runAi(fresh)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, uploading, ready.length])

  const removePage = async (p: Page) => {
    setPages((ps) => ps.filter((x) => x.key !== p.key))
    URL.revokeObjectURL(p.url)
    await dropFiles([p])
  }

  const cancel = async () => {
    if ((pages.length || title || body) && !confirm('찍은 내용을 버릴까요?')) return
    await dropFiles(pages)
    onCancel()
  }

  const save = async () => {
    const ids = ready.map((p) => p.refId!)
    const tagList = tags.split(/[,#\s]+/).map((t) => t.trim()).filter(Boolean)
    setBusy(true)
    try {
      let msg: string
      if (dest === 'append' && target) {
        const cur = entries.find((e) => e.id === target)!
        const { error } = await supabase.from('entries').update({
          photo_ids: [...cur.photo_ids, ...ids],
          body: body ? (cur.body ? `${cur.body}\n\n${body}` : body) : cur.body,
          tags: [...new Set([...cur.tags, ...tagList])],
        }).eq('id', target)
        if (error) throw error
        msg = `'${cur.title}' 기록에 ${ids.length ? `사진 ${ids.length}장을 ` : ''}더했어요`
      } else {
        const { error } = await supabase.from('entries').insert({
          family_id: family, date, title: title || (mode === 'doc' ? '문서' : '사진'), body: body || null,
          tags: tagList, person_ids: [], photo_ids: ids,
        })
        if (error) throw error
        msg = `기록에 저장했어요${ids.length ? ` (사진 ${ids.length}장)` : ''}`
      }
      if (withEvent) {
        const { error } = await supabase.from('events').insert({
          family_id: family, title: title || '쏙 기록', kind: 'plan', start_date: date, notes: body || null, person_ids: [],
        })
        if (error) throw error
        msg += ' · 일정도 만들었어요'
      }
      onSaved(msg)
    } catch (e) {
      alert(`저장 실패: ${(e as Error).message}`)
    } finally { setBusy(false) }
  }

  const total = ready.reduce((s, p) => s + (p.size ?? 0), 0)
  const canSave = !uploading && !busy && (ready.length > 0 || body.trim() || title.trim()) && (dest === 'new' || !!target)

  return (
    <div className="ssok-review">
      <header className="ssok-top">
        <button className="ghost" onClick={cancel}>✕ 취소</button>
        <b>확인하고 저장</b>
        <div className="seg">
          <button className={mode === 'doc' ? 'on' : ''} onClick={() => setMode('doc')}>문서</button>
          <button className={mode === 'photo' ? 'on' : ''} onClick={() => setMode('photo')}>사진</button>
        </div>
      </header>

      <div className="ssok-pages">
        {pages.map((p, i) => (
          <div key={p.key} className={`ssok-page ${p.state}`}>
            <img src={p.url} alt="" />
            <span className="ssok-no">{i + 1}</span>
            {p.state === 'up' && <span className="ssok-badge">올리는 중</span>}
            {p.state === 'err' && <span className="ssok-badge err">실패</span>}
            <button className="ssok-x" onClick={() => removePage(p)} aria-label="빼기">✕</button>
          </div>
        ))}
        <button className="ssok-page add" onClick={onMore}>＋<small>더 찍기</small></button>
      </div>

      {ai && <p className="hint ssok-ai">{ai}</p>}
      {mode === 'doc' && !ai && ready.length > 0 && !uploading && (
        <button className="secondary" onClick={() => runAi(ready.map((p) => p.refId!))}>📄 문서 내용 정리하기</button>
      )}

      <div className="card ssok-form">
        <div className="seg wide">
          <button className={dest === 'new' ? 'on' : ''} onClick={() => setDest('new')}>새 기록</button>
          <button className={dest === 'append' ? 'on' : ''} onClick={() => setDest('append')}>기존 기록에 추가</button>
        </div>
        {dest === 'append' ? (
          <label className="field"><span>어느 기록에 넣을까요?</span>
            <select value={target} onChange={(e) => setTarget(e.target.value)}>
              <option value="">기록 고르기</option>
              {entries.slice(0, 30).map((e) => <option key={e.id} value={e.id}>{fmt(e.date)} · {e.title}</option>)}
            </select>
          </label>
        ) : (
          <>
            <label className="field"><span>제목</span><input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={mode === 'doc' ? '예: 어린이집 안내문' : '예: 첫 눈사람'} /></label>
            <label className="field"><span>날짜</span><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
          </>
        )}
        <label className="field"><span>내용</span><textarea rows={5} value={body} onChange={(e) => setBody(e.target.value)} placeholder="메모를 남겨도 되고, 비워둬도 돼요" /></label>
        <label className="field"><span>태그</span><input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="병원, 학교, 영수증" /></label>
        <label className="check"><input type="checkbox" checked={withEvent} onChange={(e) => setWithEvent(e.target.checked)} /> 📅 이 날짜로 일정도 만들기</label>
      </div>

      <p className="hint center-text">
        {uploading ? '사진을 올리는 중이에요…' : ready.length ? `고화질(긴 변 3000px)로 저장 · ${ready.length}장 약 ${mb(total)}MB` : '사진 없이 메모만 저장해요'}
      </p>
      <button className="ssok-save" disabled={!canSave} onClick={save}>{busy ? '저장 중…' : '쏙 저장'}</button>
    </div>
  )
}

/** 저장 안 하고 나간 사진은 지움 */
async function dropFiles(pages: Page[]) {
  const ok = pages.filter((p) => p.refId)
  if (!ok.length) return
  await supabase.from('photo_refs').delete().in('id', ok.map((p) => p.refId!))
  await supabase.storage.from('photos').remove(ok.map((p) => p.full!))
  await supabase.storage.from('thumbs').remove(ok.map((p) => p.thumb!))
}
