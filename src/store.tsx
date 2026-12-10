import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import type { Change } from '../server/validation'
import type { ChronologySlice, State } from './domain'
import { createChronologyCache } from './chronologyCache'
import { dateValue, isDate, parseDate } from './dates'

export const isDesktop = window.location.protocol === 'kultura:'

class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public fields?: string[],
  ) {
    super(message)
  }
}
export async function api<T>(url: string, body?: unknown): Promise<T> {
  let response: Response
  try {
    response = await fetch(
      '/api/' + url,
      body === undefined
        ? { cache: 'no-store' }
        : {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Kultura-Request': '1' },
            body: JSON.stringify(body),
          },
    )
  } catch {
    throw new Error(isDesktop ? 'Не удалось открыть локальные данные. Повторите попытку.' :
      'Нет связи с сервером. Проверьте подключение и повторите.')
  }
  if (!response.ok) {
    const error = await response.json().catch(() => ({}))
    throw new ApiError(response.status, error.message ?? 'Сервер недоступен. Повторите попытку.', error.fields)
  }
  return response.json()
}
function monthRange(date: string) {
  const d = parseDate(date)
  return { from: date.slice(0, 7) + '-01', to: dateValue(new Date(d.getFullYear(), d.getMonth() + 1, 0)) }
}
export function shiftDate(date: string, days: number) {
  const d = parseDate(date)
  d.setDate(d.getDate() + days)
  return dateValue(d)
}
function queryRange(path: string, search: string, today: string, registered?: string | null) {
  const p = new URLSearchParams(search)
  const date = p.get('date') ?? ''
  if (path === '/progress') {
    const end = p.get('to') ?? ''
    const to = isDate(end) && (!registered || end >= registered) ? end : today
    const requested = p.get('from') ?? ''
    const from = isDate(requested) && (!registered || requested >= registered) ? requested : (registered ?? to)
    return { from: from > to ? to : from, to }
  }
  const selected = isDate(date) ? date : today
  const month = monthRange(selected)
  if (path === '/recovery') {
    const start = parseDate(month.from)
    start.setMonth(start.getMonth() - 11)
    return { from: dateValue(start), to: month.to }
  }
  return month
}
function requestQuery(path: string, search: string, today: string, registered?: string | null) {
  const params = new URLSearchParams(queryRange(path, search, today, registered))
  if (path === '/profile') params.set('chronology', '1')
  if (/^\/profile\/notes\/?$/.test(path)) params.set('notes', '1')
  if (path === '/programs') params.set('training', '1')
  if (path === '/nutrition') params.set('nutrition', '1')
  const program = path.match(/^\/programs\/([^/]+)$/)?.[1]
  const version = new URLSearchParams(search).get('version')
  if (program) params.set('program', program)
  if (program && version && /^[0-9a-f-]{36}$/i.test(version)) params.set('version', version)
  return params.toString()
}
type Store = {
  chronology: ReturnType<typeof createChronologyCache>
  getRevision: () => number
  programDrafts: Record<string, Record<string, string>>
  updateProgramDraft: (programId: string, update: (days: Record<string, string>) => Record<string, string>) => void
  data: State | null
  ready: boolean
  canRegister: boolean
  error: string
  refresh: () => Promise<void>
  logout: () => Promise<void>
  change: (change: Change, id: string, revision: number) => Promise<void>
}
const Context = createContext<Store | null>(null)
export const useStore = () => useContext(Context)!
export const useDiary = () => useStore().data!
export function Provider({ children }: { children: ReactNode }) {
  const location = useLocation()
  const [view, setView] = useState(() => ({ latest: null as State | null, pages: new Map<string, State>() }))
  const [chronology] = useState(() => createChronologyCache((from, to) =>
    api<ChronologySlice>('chronology?' + new URLSearchParams({ from, to }))))
  const [programDrafts, setProgramDrafts] = useState<Store['programDrafts']>({})
  const [ready, setReady] = useState(false)
  const [canRegister, setCanRegister] = useState(false)
  const [error, setError] = useState('')
  const seq = useRef(0)
  const here = useRef(location)
  here.current = location
  const snapshot = useRef<Pick<State, 'today' | 'revision'> & { registered?: string | null } | null>(null)
  const pending = useRef<{ query: string; request: Promise<void> } | null>(null)
  const clearDiary = useCallback(() => {
    snapshot.current = null
    chronology.reset(null)
    setProgramDrafts({})
    setView((current) => current.latest ? { latest: null, pages: new Map() } : current)
  }, [chronology])
  const refresh = useCallback((force = true) => {
    const { pathname, search } = here.current
    const guessed = snapshot.current?.today ?? dateValue(new Date())
    const requested = requestQuery(pathname, search, guessed, snapshot.current?.registered)
    if (!force && pending.current?.query === requested) return pending.current.request

    const run = ++seq.current
    setError('')
    const request = (async () => {
      try {
        const session = snapshot.current ? { signedIn: true }
          : await api<{ signedIn: boolean; canRegister?: boolean }>('session')
        if (run !== seq.current) return
        setCanRegister(Boolean(session.canRegister))
        if (session.signedIn) {
          let query = requested
          let next = await api<State>('state?' + query)
          if (run !== seq.current) return
          const actual = requestQuery(pathname, search, next.today, next.profile?.diaryStartedOn)
          if (query !== actual) {
            query = actual
            next = await api<State>('state?' + query)
            if (run !== seq.current) return
          }
          if (snapshot.current?.revision !== next.revision || snapshot.current.today !== next.today) {
            chronology.reset(next.revision)
          }
          snapshot.current = { today: next.today, revision: next.revision, registered: next.profile?.diaryStartedOn }
          setView((current) => {
            const sameRevision = current.latest?.revision === next.revision && current.latest.today === next.today
            const cached = sameRevision ? current.pages.get(query) : undefined
            if (cached && cached === current.latest) return current
            const pages = sameRevision ? new Map(current.pages) : new Map<string, State>()
            const latest = cached ?? next
            pages.delete(query)
            pages.set(query, latest)
            const oldest = pages.keys().next().value
            if (pages.size > 8 && oldest !== undefined) pages.delete(oldest)
            return { latest, pages }
          })
        } else {
          clearDiary()
        }
        setError('')
        setReady(true)
      } catch (e) {
        if (run !== seq.current) return
        if (e instanceof ApiError && e.status === 401) {
          clearDiary()
          setError('')
          setReady(true)
          return
        }
        setError((e as Error).message)
        setReady(true)
        throw e
      } finally {
        if (run === seq.current) pending.current = null
      }
    })()
    pending.current = { query: requested, request }
    return request
  }, [chronology, clearDiary])
  const query = requestQuery(location.pathname, location.search, view.latest?.today ?? dateValue(new Date()), view.latest?.profile?.diaryStartedOn)
  const cached = view.pages.get(query)
  const data = cached ?? view.latest
  const reuse = useRef(false)
  reuse.current = isDesktop && Boolean(cached) && !pending.current
  useEffect(() => {
    if (!document.hidden && !reuse.current) void refresh(false).catch(() => {})
  }, [refresh, query])
  useEffect(() => {
    const update = () => {
      if (!document.hidden) void refresh(false).catch(() => {})
    }
    window.addEventListener('focus', update)
    document.addEventListener('visibilitychange', update)
    return () => {
      window.removeEventListener('focus', update)
      document.removeEventListener('visibilitychange', update)
    }
  }, [refresh])
  async function change(change: Change, requestId: string, revision: number) {
    try {
      await api('changes', { change, requestId, revision })
    } catch (e) {
      if (e instanceof ApiError && !e.fields?.length && [401, 409].includes(e.status)) await refresh()
      throw e
    }
    await refresh()
  }
  async function logout() {
    await api('logout', {})
    ++seq.current
    pending.current = null
    clearDiary()
    setError('')
  }
  return (
    <Context.Provider
      value={{
        canRegister,
        chronology,
        getRevision: () => snapshot.current?.revision ?? 0,
        programDrafts,
        updateProgramDraft: (programId, update) => setProgramDrafts((current) => ({
          ...current,
          [programId]: update(current[programId] ?? {}),
        })),
        data,
        ready: ready && (!data || Boolean(cached)),
        error,
        refresh,
        change,
        logout,
      }}
    >
      {children}
    </Context.Provider>
  )
}
export function useMutation(followRevision = false) {
  const { data, change, getRevision } = useStore()
  const revision = useRef(data?.revision ?? 0)
  if (followRevision) revision.current = data?.revision ?? 0
  const last = useRef<{ json: string; id: string } | undefined>(undefined)
  return async (entry: Change) => {
    const json = JSON.stringify(entry)
    if (last.current?.json !== json) last.current = { json, id: crypto.randomUUID() }
    try {
      await change(entry, last.current.id, revision.current)
      last.current = undefined
      revision.current = getRevision()
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) revision.current = getRevision()
      throw e
    }
  }
}
export { queryRange }
