import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import type { Change } from '../server/validation'
import type { State, Values } from './domain'
import { dateValue, isDate, parseDate } from './dates'

export const isDesktop = window.location.protocol === 'kultura:'

class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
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
    throw new ApiError(response.status, error.message ?? 'Сервер недоступен. Повторите попытку.')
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
function queryRange(path: string, search: string, today: string) {
  const p = new URLSearchParams(search)
  const date = p.get('date') ?? ''
  if (path === '/progress') {
    const to = isDate(p.get('to') ?? '') ? p.get('to')! : today
    const from = isDate(p.get('from') ?? '') ? p.get('from')! : shiftDate(to, -29)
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
function requestQuery(path: string, search: string, today: string) {
  const params = new URLSearchParams(queryRange(path, search, today))
  if (path === '/profile') params.set('chronology', '1')
  if (path === '/nutrition') params.set('nutrition', '1')
  const program = path.match(/^\/programs\/([^/]+)$/)?.[1]
  const version = new URLSearchParams(search).get('version')
  if (program) params.set('program', program)
  if (program && version && /^[0-9a-f-]{36}$/i.test(version)) params.set('version', version)
  return params.toString()
}
type Store = {
  getRevision: () => number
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
  const [data, setData] = useState<State | null>(null)
  const [loaded, setLoaded] = useState('')
  const [ready, setReady] = useState(false)
  const [canRegister, setCanRegister] = useState(false)
  const [error, setError] = useState('')
  const seq = useRef(0)
  const here = useRef(location)
  here.current = location
  const snapshot = useRef(data)
  snapshot.current = data
  const refresh = useCallback(async () => {
    const run = ++seq.current
    try {
      const session = snapshot.current ? { signedIn: true }
        : await api<{ signedIn: boolean; canRegister?: boolean }>('session')
      let next: State | null = null
      let query = ''
      if (session.signedIn) {
        const { pathname, search } = here.current
        const guessed = snapshot.current?.today ?? dateValue(new Date())
        query = requestQuery(pathname, search, guessed)
        next = await api<State>('state?' + query)
        const actual = requestQuery(pathname, search, next.today)
        if (query !== actual) {
          query = actual
          next = await api<State>('state?' + query)
        }
      }
      if (run === seq.current) {
        setCanRegister(Boolean(session.canRegister))
        snapshot.current = next
        setData(next)
        setLoaded(query)
        setError('')
        setReady(true)
      }
    } catch (e) {
      if (run !== seq.current) return
      if (e instanceof ApiError && e.status === 401) {
        snapshot.current = null
        setData(null)
        setError('')
        setReady(true)
        return
      }
      setError((e as Error).message)
      setReady(true)
      throw e
    }
  }, [])
  const query = requestQuery(location.pathname, location.search, data?.today ?? dateValue(new Date()))
  useEffect(() => {
    const update = () => {
      if (!document.hidden) void refresh().catch(() => {})
    }
    update()
    window.addEventListener('focus', update)
    document.addEventListener('visibilitychange', update)
    return () => {
      window.removeEventListener('focus', update)
      document.removeEventListener('visibilitychange', update)
    }
  }, [refresh, query])
  async function change(change: Change, requestId: string, revision: number) {
    try {
      await api('changes', { change, requestId, revision })
    } catch (e) {
      if (e instanceof ApiError && [401, 409].includes(e.status)) await refresh()
      throw e
    }
    await refresh()
  }
  async function logout() {
    await api('logout', {})
    ++seq.current
    snapshot.current = null
    setData(null)
    setError('')
  }
  return (
    <Context.Provider
      value={{
        canRegister,
        getRevision: () => snapshot.current?.revision ?? 0,
        data,
        ready: ready && (!data || loaded === query),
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

export function useLatestValues(date: string, exclude?: string) {
  const [result, setResult] = useState<{ key: string; values: Values } | null>(null)
  const revision = useDiary().revision
  const key = date + ':' + (exclude ?? '') + ':' + revision
  useEffect(() => {
    let active = true
    if (isDate(date)) {
      const query = new URLSearchParams({ on: date })
      if (exclude) query.set('exclude', exclude)
      void api<Values>('latest-values?' + query)
        .then((values) => {
          if (active) setResult({ key, values })
        })
        .catch(() => {})
    }
    return () => {
      active = false
    }
  }, [key, date, exclude])
  return result?.key === key ? result.values : {}
}
