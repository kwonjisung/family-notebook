import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'
import { useRows } from './app'

export type Routine = {
  id: string; family_id: string; title: string; icon: string | null
  interval_days: number; last_done_on: string; created_at: string
}

/** 기기 시간 기준 오늘. dates.ts의 today()는 UTC라 한국에서 오전 9시 전에는 어제가 되어 지난 날수가 틀어짐 */
export function localToday() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** 지난 날수, 막대 비율, 표시 문구. 주기를 넘기면 over(빨강), 다 차거나 80% 이상이면 soon */
export function routineStatus(r: Pick<Routine, 'interval_days' | 'last_done_on'>, on = localToday()) {
  const elapsed = Math.max(0, Math.round((Date.parse(on) - Date.parse(r.last_done_on)) / 86400000))
  const left = r.interval_days - elapsed
  const ratio = elapsed / r.interval_days
  return {
    elapsed, left, ratio,
    pct: Math.min(100, ratio * 100),
    cls: left < 0 ? 'over' : left === 0 ? 'today' : ratio >= 0.8 ? 'soon' : '',
    label: left < 0 ? `${-left}일 지남` : left === 0 ? '오늘 할 차례' : `${left}일 남음`,
    ago: elapsed === 0 ? '오늘 했어요' : elapsed === 1 ? '어제 했어요' : `${elapsed}일 전에 했어요`,
  }
}

/** 급한 순서: 남은 날이 적은 것부터, 같으면 막대가 더 찬 것부터 */
export function byUrgency(a: Routine, b: Routine) {
  const x = routineStatus(a), y = routineStatus(b)
  return x.left - y.left || y.ratio - x.ratio || a.title.localeCompare(b.title)
}

/** 반복 관리 목록 + "했어요"와 되돌리기 (반복 관리 화면과 홈 위젯이 같이 씀) */
export function useRoutines() {
  const { rows, loading, reload } = useRows<Routine>('routines')
  const [undo, setUndo] = useState<Routine | null>(null)

  useEffect(() => {
    if (!undo) return
    const t = setTimeout(() => setUndo(null), 6000)
    return () => clearTimeout(t)
  }, [undo])

  const setDone = useCallback(async (r: Routine, date: string) => {
    const { error } = await supabase.from('routines').update({ last_done_on: date }).eq('id', r.id)
    if (error) { alert(error.message); return false }
    await reload()
    return true
  }, [reload])

  const markDone = useCallback(async (r: Routine) => { if (await setDone(r, localToday())) setUndo(r) }, [setDone])
  const undoDone = useCallback(async () => { if (undo && await setDone(undo, undo.last_done_on)) setUndo(null) }, [undo, setDone])

  return { rows: [...rows].sort(byUrgency), loading, reload, markDone, undo, undoDone }
}
