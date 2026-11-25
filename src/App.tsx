import { lazy, Suspense } from 'react'
import { Button } from '@mantine/core'
import { Link, NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { Provider, useStore } from './store'
import { AuthPage, NotFoundPage, ProfileForm } from './pages/AccountPages'
import { JournalPage } from './pages/JournalPage'
import { ProgramsPage, ProgramPage } from './pages/ProgramsPage'
import { NutritionPage } from './pages/NutritionPage'
import { ProfilePage } from './pages/ProfilePage'
import { RecoveryPage } from './pages/RecoveryPage'
const ProgressPage = lazy(() => import('./pages/ProgressPage'))
const links = [
  ['/', 'Дневник'],
  ['/nutrition', 'Питание'],
  ['/programs', 'Тренировки'],
  ['/profile', 'Профиль'],
]
function Shell() {
  const { ready, data, error, refresh } = useStore()
  const { pathname, search } = useLocation()
  const privateUI = Boolean(data?.profile)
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
        {!ready ? (
          <p role="status">Загрузка…</p>
        ) : !data ? (
          error ? null : login ? (
            <AuthPage key={pathname} register={pathname === '/register'} />
          ) : (
            <Navigate replace to={'/login?next=' + encodeURIComponent(pathname + search)} />
          )
        ) : !data.profile ? (
          <ProfileForm />
        ) : login ? (
          <Navigate replace to={safeNext(search)} />
        ) : (
          <Suspense fallback={<p role="status">Загрузка…</p>}>
            <Routes>
              <Route index element={<JournalPage />} />
              <Route path="nutrition" element={<NutritionPage />} />
              <Route path="programs" element={<ProgramsPage />} />
              <Route path="programs/:id" element={<ProgramPage />} />
              <Route path="profile" element={<ProfilePage />} />
              <Route path="profile/measurements" element={<ProfileForm />} />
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
