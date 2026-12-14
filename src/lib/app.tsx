import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './supabase'
import type { Family, Membership } from './types'

type Ctx = {
  session: Session | null
  loading: boolean
  families: Family[]
  family: Family | null
  members: Membership[]
  selectFamily: (id: string) => void
  reload: () => Promise<void>
}

const AppCtx = createContext<Ctx | null>(null)
const KEY = 'family-notebook:family'

export function AppProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)
  const [families, setFamilies] = useState<Family[]>([])
  const [familyId, setFamilyId] = useState<string | null>(localStorage.getItem(KEY))
  const [members, setMembers] = useState<Membership[]>([])

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); if (!data.session) setLoading(false) })
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  const reload = useCallback(async () => {
    if (!session) { setFamilies([]); return }
    const { data } = await supabase.from('families').select('id,name,invite_code').order('created_at')
    setFamilies(data ?? [])
    setLoading(false)
  }, [session])

  useEffect(() => { reload() }, [reload])

  const family = families.find((f) => f.id === familyId) ?? families[0] ?? null

  useEffect(() => {
    if (!family) { setMembers([]); return }
    supabase.from('memberships').select('*').eq('family_id', family.id).then(({ data }) => setMembers(data ?? []))
  }, [family])

  const selectFamily = (id: string) => { localStorage.setItem(KEY, id); setFamilyId(id) }

  return (
    <AppCtx.Provider value={{ session, loading, families, family, members, selectFamily, reload }}>
      {children}
    </AppCtx.Provider>
  )
}

export function useApp() {
  const c = useContext(AppCtx)
  if (!c) throw new Error('AppProvider missing')
  return c
}

/** 현재 가족이 정해진 화면에서 사용 */
export function useFamily() {
  const { family } = useApp()
  if (!family) throw new Error('family not selected')
  return family
}

/** 가족 단위 테이블을 불러오는 작은 훅 */
export function useRows<T>(table: string, opts?: { order?: string; ascending?: boolean; eq?: [string, string] }) {
  const family = useFamily()
  const [rows, setRows] = useState<T[]>([])
  const [loading, setLoading] = useState(true)
  const order = opts?.order ?? 'created_at'
  const ascending = opts?.ascending ?? false
  const eqCol = opts?.eq?.[0]
  const eqVal = opts?.eq?.[1]
  const load = useCallback(async () => {
    let q = supabase.from(table).select('*').eq('family_id', family.id)
    if (eqCol && eqVal) q = q.eq(eqCol, eqVal)
    const { data, error } = await q.order(order, { ascending })
    if (error) console.error(error)
    setRows((data ?? []) as T[])
    setLoading(false)
  }, [table, family.id, order, ascending, eqCol, eqVal])
  useEffect(() => { load() }, [load])
  return { rows, loading, reload: load }
}
