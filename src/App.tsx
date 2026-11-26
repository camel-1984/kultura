import { lazy, Suspense, type ReactNode } from 'react'
import { Button, Skeleton } from '@mantine/core'
import { Link, NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { isDesktop, Provider, useStore } from './store'
import { AuthPage, NotFoundPage, ProfileForm } from './pages/AccountPages'
import { JournalPage } from './pages/JournalPage'
import { ProgramsPage, ProgramPage } from './pages/ProgramsPage'
import { NutritionPage } from './pages/NutritionPage'
import { RecoveryPage } from './pages/RecoveryPage'
const ProgressPage = lazy(() => import('./pages/ProgressPage'))
const loadProfile = () => import('./pages/ProfilePage')
const ProfilePage = lazy(loadProfile)
const links = [
  ['/', 'Дневник'],
  ['/nutrition', 'Питание'],
  ['/programs', 'Тренировки'],
  ['/profile', 'Профиль'],
]
function ProgressSkeleton() {
  return (
    <section aria-label="Загрузка прогресса" role="status" className="progress-skeleton">
      <Skeleton height={36} width={112} />
      <Skeleton height={55} width={210} />
      <div className="filters">
        {[1, 2, 3].map((part) => <Skeleton key={part} height={38} />)}
      </div>
      <Skeleton height={78} />
      <Skeleton height={114} />
    </section>
  )
}
function ProfileSkeleton() {
  return (
    <section aria-label="Загрузка профиля" role="status" className="page-skeleton">
      <div className="page-top">
        <Skeleton height={55} width={210} />
        <div className="actions">
          <Skeleton height={36} width={150} />
          <Skeleton height={36} width={80} />
        </div>
      </div>
      <div className="panel">
        <Skeleton height={32} width={135} />
        <div className="summary">
          {[1, 2, 3, 4].map((part) => <Skeleton key={part} height={58} />)}
        </div>
      </div>
      <Skeleton height={34} width={220} />
      <Skeleton height={60} />
      <Skeleton height={236} />
    </section>
  )
}
function RecoverySkeleton() {
  return (
    <section aria-label="Загрузка восстановления" role="status" className="page-skeleton">
      <Skeleton height={36} width={112} />
      <Skeleton height={55} width="min(100%, 320px)" />
      <div className="columns calendar-layout">
        <Skeleton height={330} />
        <Skeleton height={310} />
      </div>
      <Skeleton height={36} width={150} />
    </section>
  )
}
const skeletons: Record<string, ReactNode> = {
  '/profile': <ProfileSkeleton />,
  '/recovery': <RecoverySkeleton />,
  '/progress': <ProgressSkeleton />,
}
function Shell() {
  const { ready, data, error, refresh, canRegister } = useStore()
  const { pathname, search } = useLocation()
  const loading = skeletons[pathname] ?? <p role="status">Загрузка…</p>
  const privateUI = Boolean(data?.profile)
  const entry = canRegister ? '/register' : '/login'
  const entryRoute = isDesktop ? pathname === entry : pathname === '/login' || pathname === '/register'
  const login = pathname === '/login' || pathname === '/register'
  return (
    <>
      <header>
        <div className="container header">
          <Link className="brand" to="/">
            Культура<span aria-hidden="true">.</span>
          </Link>
          {privateUI && (
            <nav aria-label="Основная навигация">
              <ul className="nav-list">
                {links.map(([to, label]) => (
                  <li key={to}>
                    <NavLink
                      to={to}
                      onPointerEnter={to === '/profile' ? () => void loadProfile().catch(() => {}) : undefined}
                      onFocus={to === '/profile' ? () => void loadProfile().catch(() => {}) : undefined}
                      end={to === '/'}
                      className={
                        to === '/' && ['/progress', '/recovery'].includes(pathname) ? 'sub-active' : undefined
                      }
                    >
                      {label}
                    </NavLink>
                  </li>
                ))}
              </ul>
            </nav>
          )}
        </div>
      </header>
      <main className="container">
        {error && (
          <div role="alert" className="error-line">
            {error}{' '}
            <Button variant="subtle" onClick={() => void refresh().catch(() => {})}>
              Повторить
            </Button>
          </div>
        )}
        {!ready && !(privateUI && pathname === '/nutrition') ? (
          loading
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
              <Route index element={<JournalPage />} />
              <Route path="nutrition" element={<NutritionPage />} />
              <Route path="programs" element={<ProgramsPage />} />
              <Route path="programs/:id" element={<ProgramPage />} />
              <Route path="profile" element={<ProfilePage />} />
              <Route path="profile/measurements" element={<Navigate replace to="/profile" />} />
              <Route path="profile/bio" element={<Navigate replace to="/profile" />} />
              <Route path="onboarding" element={<Navigate replace to="/" />} />
              <Route path="progress" element={<ProgressPage />} />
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
    <Provider>
      <Shell />
    </Provider>
  )
}
