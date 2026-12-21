import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import type { Change } from '../server/validation'
import { zonedDate, type ChronologySlice, type WeightPoint, type RatingPoint, type State, type TrainingStatisticsGroup } from './domain'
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
export async function api<T>(url: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  let response: Response
  try {
    response = await fetch(
      '/api/' + url,
      body === undefined
        ? { cache: 'no-store', signal }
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
export function queryRange(path: string, search: string, today: string, registered?: string | null) {
  const p = new URLSearchParams(search)
  const date = p.get('date') ?? ''
  if (path === '/progress' || isDesktop && /^\/progress\/gallery\/?$/.test(path)) {
    const end = p.get('to') ?? ''
    const to = isDate(end) && end <= today && (!registered || end >= registered) ? end : today
    const requested = p.get('from') ?? ''
    const from = isDate(requested) && (!registered || requested >= registered) ? requested : (registered ?? to)
    return { from: from > to ? to : from, to }
  }
  const selected = isDate(date) && date <= today && (!registered || date >= registered) ? date : today
  const month = monthRange(selected)
  if (month.to > today) month.to = today
  if (path === '/recovery') {
    const start = parseDate(month.from)
    start.setMonth(start.getMonth() - 11)
    return { from: dateValue(start), to: month.to }
  }
  return month
}
function requestQuery(path: string, search: string, today: string, registered?: string | null) {
  const params = new URLSearchParams(queryRange(path, search, today, registered))
  if (/^\/progress(?:\/gallery)?\/?$/.test(path)) params.set('measurementsOnly', '1')
  if (/^\/profile\/notes\/?$/.test(path)) params.set('notes', '1')
  if (path === '/programs') params.set('training', '1')
  if (path === '/nutrition' || isDesktop && /^\/nutrition\/bludo\/?$/.test(path)) params.set('nutrition', '1')
  const program = path.match(/^\/programs\/([^/]+)$/)?.[1]
  if (program && !(isDesktop && program === 'statistics')) {
    params.set('program', program)
    const version = new URLSearchParams(search).get('version')
    if (version && /^[0-9a-f-]{36}$/i.test(version)) params.set('version', version)
  }
  return params.toString()
}
function cachePage(pages: Map<string, State>, key: string, page: State, active = key) {
  const next = new Map(pages)
  next.delete(key)
  next.set(key, page)
  if (next.size > 8) {
    for (const oldest of next.keys()) {
      if (oldest === active) continue
      next.delete(oldest)
      break
    }
  }
  return next
}
function createSeriesCache<Key extends string | number, History>(read: (key: Key) => Promise<History>) {
  let entry: { key: Key; request: Promise<History>; data?: History } | undefined
  return {
    get(key: Key) {
      return entry?.key === key ? entry.data : undefined
    },
    load(key: Key) {
      if (entry?.key === key) return entry.request
      const request = read(key).then((data) => {
        if (entry?.request === request) entry.data = data
        return data
      }, (error: unknown) => {
        if (entry?.request === request) entry = undefined
        throw error
      })
      entry = { key, request }
      return request
    },
    clear() {
      entry = undefined
    },
  }
}
function createTrainingStatisticsCache() {
  return createSeriesCache<number, TrainingStatisticsGroup[]>(() => api('training-statistics'))
}

function createDiaryCharts() {
  return {
    weight: createSeriesCache(async (to: string) =>
      (await api<WeightPoint[]>('weight-history?to=' + to)).map(({ date, weight }) => ({ id: date, date, value: weight }))),
    rating: createSeriesCache(async (to: string) =>
      (await api<RatingPoint[]>('rating-history?to=' + to)).map(({ id, date, rating }) => ({ id, date, value: rating }))),
  }
}

type PreparedPath = '/nutrition' | '/programs' | `/programs/${string}` | '/recovery'
type Store = {
  charts: ReturnType<typeof createDiaryCharts>
  chronology: ReturnType<typeof createChronologyCache>
  trainingStatistics: ReturnType<typeof createTrainingStatisticsCache>
  getRevision: () => number
  programDrafts: Record<string, Record<string, string>>
  updateProgramDraft: (programId: string, update: (days: Record<string, string>) => Record<string, string>) => void
  data: State | null
  localToday: string
  ready: boolean
  canRegister: boolean
  error: string
  preparePage: (path: PreparedPath, search?: string) => void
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
  const [charts] = useState(createDiaryCharts)
  const [trainingStatistics] = useState(createTrainingStatisticsCache)
  const [programDrafts, setProgramDrafts] = useState<Store['programDrafts']>({})
  const [localToday, setLocalToday] = useState(() => dateValue(new Date()))
  const [ready, setReady] = useState(false)
  const [canRegister, setCanRegister] = useState(false)
  const [error, setError] = useState('')
  const seq = useRef(0)
  const here = useRef(location)
  here.current = location
  const snapshot = useRef<Pick<State, 'today' | 'revision'> & { registered?: string | null } | null>(null)
  const pending = useRef<{ query: string; request: Promise<void>; controller: AbortController } | null>(null)
  const prepared = useRef<{ query: string; request: Promise<State> } | null>(null)
  function preparePage(path: PreparedPath, search = '') {
    const current = snapshot.current
    if (!isDesktop || !current || pending.current || !ready) return
    const target = requestQuery(path, search, current.today, current.registered)
    if (view.pages.has(target) || prepared.current?.query === target) return
    const request = api<State>('state?' + target)
    prepared.current = { query: target, request }
    void request.then((page) => {
      if (prepared.current?.request !== request) return
      prepared.current = null
      if (page.revision !== current.revision || page.today !== current.today) return
      setView((view) => {
        if (!view.latest || view.latest.revision !== page.revision || view.latest.today !== page.today) return view
        return { ...view, pages: cachePage(view.pages, target, page, query) }
      })
    }, () => {
      if (prepared.current?.request === request) prepared.current = null
    })
  }
  const clearDiary = useCallback(() => {
    prepared.current = null
    snapshot.current = null
    chronology.reset(null)
    trainingStatistics.clear()
    charts.weight.clear()
    charts.rating.clear()
    setProgramDrafts({})
    setView((current) => current.latest ? { latest: null, pages: new Map() } : current)
  }, [charts, chronology, trainingStatistics])
  const refresh = useCallback((force = true) => {
    const { pathname, search } = here.current
    const guessed = snapshot.current?.today ?? dateValue(new Date())
    const requested = requestQuery(pathname, search, guessed, snapshot.current?.registered)
    if (!force && pending.current?.query === requested) return pending.current.request

    const preload = !force && prepared.current?.query === requested ? prepared.current.request : undefined
    prepared.current = null
    const run = ++seq.current
    pending.current?.controller.abort()
    const controller = new AbortController()
    const read = <T,>(url: string) => api<T>(url, undefined, controller.signal)
    setError('')
    const request = (async () => {
      try {
        const bootstrap = isDesktop && pathname === '/' && !search
        const session: { signedIn: boolean; canRegister?: boolean; state?: State } =
          snapshot.current ? { signedIn: true } : await read(bootstrap ? 'bootstrap' : 'session')
        if (run !== seq.current) return
        setCanRegister(Boolean(session.canRegister))
        if (session.signedIn) {
          let query = requested
          let next = session.state ?? await (preload ?? read<State>('state?' + query))
          if (run !== seq.current) return
          const actual = requestQuery(pathname, search, next.today, next.profile?.diaryStartedOn)
          if (query !== actual) {
            query = actual
            if (!session.state) next = await read<State>('state?' + query)
            if (run !== seq.current) return
          }
          if (snapshot.current?.revision !== next.revision || snapshot.current.today !== next.today) {
            trainingStatistics.clear()
            chronology.reset(next.revision)
            charts.weight.clear()
            charts.rating.clear()
          }
          snapshot.current = { today: next.today, revision: next.revision, registered: next.profile?.diaryStartedOn }
          setView((current) => {
            const sameRevision = current.latest?.revision === next.revision && current.latest.today === next.today
            const cached = sameRevision ? current.pages.get(query) : undefined
            if (cached && cached === current.latest) return current
            const latest = cached ?? next
            const pages = sameRevision ? cachePage(current.pages, query, latest) : new Map([[query, latest]])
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
    pending.current = { query: requested, request, controller }
    return request
  }, [charts, chronology, clearDiary, trainingStatistics])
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
  const zone = view.latest?.profile?.zone
  useEffect(() => {
    if (!isDesktop) return
    let timer: number
    function checkDate() {
      const now = new Date()
      if (!zone) setLocalToday(dateValue(now))
      else if (snapshot.current && zonedDate(zone, now) !== snapshot.current.today) {
        void refresh().catch(() => {})
      }
      timer = window.setTimeout(checkDate, 60_000 - now.getTime() % 60_000)
    }
    checkDate()
    return () => window.clearTimeout(timer)
  }, [zone, refresh])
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
    pending.current?.controller.abort()
    pending.current = null
    clearDiary()
    setError('')
  }
  return (
    <Context.Provider
      value={{
        canRegister,
        charts,
        chronology,
        trainingStatistics,
        getRevision: () => snapshot.current?.revision ?? 0,
        programDrafts,
        updateProgramDraft: (programId, update) => setProgramDrafts((current) => ({
          ...current,
          [programId]: update(current[programId] ?? {}),
        })),
        data,
        localToday,
        ready: ready && (!data || Boolean(cached)),
        error,
        preparePage,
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
