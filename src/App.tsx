import { Suspense, useLayoutEffect, useRef } from 'react'
import { Button } from '@mantine/core'
import { Link, NavLink, Navigate, Route, Routes, useLocation, useNavigationType } from 'react-router-dom'
import { isDesktop, Provider, useStore } from './store'
import { AuthPage, NotFoundPage, ProfileForm } from './pages/AccountPages'
import { JournalPage } from './pages/JournalPage'
import { ProgramsPage, ProgramPage } from './pages/ProgramsPage'
import { NutritionPage } from './pages/NutritionPage'
import { RecoveryPage } from './pages/RecoveryPage'
import ProfilePage from './pages/ProfilePage'
import { NotesPage } from './pages/NotesPage'
import { PageSkeleton } from './components/PageSkeleton'
import { preloadTrainingScreens, progressScreen, statisticsScreen } from './trainingScreens'
import { bludoPath, bludoScreen, galleryPath, galleryScreen } from './photoDiaryScreen'
import { BludoTransition } from './bludo/BludoTransition'
const TrainingStatistics = statisticsScreen.Component
const ProgressPage = progressScreen.Component
const BludoPage = bludoScreen.Component
const GalleryPage = galleryScreen.Component
const statisticsPath = /^\/programs\/statistics\/?$/
const links = [
  ['/', 'Дневник'],
  ['/nutrition', 'Питание'],
  ['/programs', 'Тренировки'],
  ['/profile', 'Профиль'],
]
function Shell() {
  const { ready, data, error, refresh, preparePage, canRegister } = useStore()
  const { pathname, search } = useLocation()
  const collapseCharts = useRef<() => void>(null)
  function prepareNutrition() {
    preparePage('/nutrition')
  }
  function prepareTraining() {
    preparePage('/programs')
    preloadTrainingScreens()
  }
  const prepareLink: Record<string, (() => void) | undefined> = isDesktop
    ? { '/programs': prepareTraining, '/nutrition': prepareNutrition }
    : {}
  const statistics = isDesktop && statisticsPath.test(pathname)
  const bludo = isDesktop && bludoPath.test(pathname)
  const gallery = isDesktop && galleryPath.test(pathname)
  const navigation = useNavigationType()
  const previousPath = useRef(pathname)
  useLayoutEffect(() => {
    if (previousPath.current !== pathname && navigation !== 'POP') {
      window.scrollTo({ top: 0, behavior: 'instant' })
    }
    previousPath.current = pathname
  }, [pathname, navigation])
  const lastReadyPath = useRef<string | null>(null)
  useLayoutEffect(() => {
    if (ready && data?.profile) lastReadyPath.current = pathname
  }, [ready, data?.profile, pathname])
  const loading = <PageSkeleton pathname={pathname} />
  const privateUI = Boolean(data?.profile)
  const photoMode = (bludo || gallery) && privateUI
  const programId = /^\/programs\/([^/]+)\/?$/.exec(pathname)?.[1]
  const partialLoading = privateUI && (
    (lastReadyPath.current === pathname && (pathname === '/recovery' || pathname === '/')) ||
    pathname === '/nutrition' || pathname === '/progress' || statistics || bludo || gallery ||
    (programId && data?.versions.some(({ programId: versionProgram }) => versionProgram === programId)))
  const entry = canRegister ? '/register' : '/login'
  const entryRoute = isDesktop ? pathname === entry : pathname === '/login' || pathname === '/register'
  const login = pathname === '/login' || pathname === '/register'
  return (
    <>
      {!photoMode && <header className="app-header">
        <div className="container header">
          <Link className="brand" to="/" onClick={() => collapseCharts.current?.()}>
            Культура<span aria-hidden="true">.</span>
          </Link>
          {privateUI && (
            <nav aria-label="Основная навигация">
              <ul className="nav-list">
                {links.map(([to, label]) => (
                  <li key={to}>
                    <NavLink
                      to={to}
                      data-label={label}
                      onPointerEnter={prepareLink[to]}
                      onFocus={prepareLink[to]}
                      end={to === '/'}
                      className={
                        to === '/' && ['/progress', '/recovery'].includes(pathname) ? 'sub-active' : undefined
                      }
                    >
                      <span>{label}</span>
                    </NavLink>
                  </li>
                ))}
              </ul>
            </nav>
          )}
        </div>
      </header>}
      <main className={'container' + (photoMode ? ' photo-diary-main' :
        statistics && privateUI ? ' training-statistics-main' : '')}>
        {error && (
          <div role="alert" className="error-line">
            {error}{' '}
            <Button variant="subtle" onClick={() => void refresh().catch(() => {})}>
              Повторить
            </Button>
          </div>
        )}
        {!ready && !partialLoading ? (
          error ? null : loading
        ) : !data ? (
          error ? null : entryRoute ? (
            <AuthPage key={pathname} register={pathname === '/register'} />
          ) : (
            <Navigate replace to={entry + '?next=' + encodeURIComponent(login ? safeNext(search) : pathname + search)} />
          )
        ) : !data.profile ? (
          <ProfileForm />
        ) : login ? (
          <Navigate replace to={safeNext(search)} />
        ) : (
          <Suspense fallback={loading}>
            <Routes>
              <Route index element={<JournalPage collapseCharts={collapseCharts} />} />
              <Route path="nutrition" element={<NutritionPage />} />
              {isDesktop && <Route path="nutrition/bludo" element={<BludoPage />} />}
              <Route path="programs" element={<ProgramsPage />} />
              {isDesktop && <Route path="programs/statistics" element={<TrainingStatistics />} />}
              <Route path="programs/:id" element={<ProgramPage key={pathname} />} />
              <Route path="profile" element={<ProfilePage />} />
              <Route path="profile/notes" element={<NotesPage />} />
              <Route path="profile/measurements" element={<Navigate replace to="/profile" />} />
              <Route path="profile/bio" element={<Navigate replace to="/profile" />} />
              <Route path="onboarding" element={<Navigate replace to="/" />} />
              <Route path="progress" element={<ProgressPage />} />
              {isDesktop && <Route path="progress/gallery" element={<GalleryPage />} />}
              <Route path="recovery" element={<RecoveryPage />} />
              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </Suspense>
        )}
      </main>
    </>
  )
}
function safeNext(search: string) {
  const next = new URLSearchParams(search).get('next')
  return next && /^\/(?![\/\\])/.test(next) ? next : '/'
}
export function App() {
  return (
    <BludoTransition>
      <Provider>
        <Shell />
      </Provider>
    </BludoTransition>
  )
}
