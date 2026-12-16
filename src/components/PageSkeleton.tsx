import { LoadingRegion, SkeletonBlock } from './Skeleton'

function SkeletonPanel({ height = 144 }: { height?: number }) {
  return (
    <div className="panel skeleton-stack" style={{ minBlockSize: height }}>
      <SkeletonBlock height={20} width={138} />
      <SkeletonBlock height={12} width="78%" />
      <SkeletonBlock height={12} width="56%" />
    </div>
  )
}

function SkeletonCards({ count, className = 'catalog', height = 112 }: {
  count: number
  className?: string
  height?: number
}) {
  return (
    <div className={className}>
      {Array.from({ length: count }, (_, index) => <SkeletonPanel key={index} height={height} />)}
    </div>
  )
}

function SkeletonCalendar() {
  return (
    <div className="panel skeleton-stack">
      <SkeletonBlock height={24} width={122} />
      <div className="actions">
        <SkeletonBlock height={36} width={110} />
        <SkeletonBlock height={36} width={80} />
      </div>
      <div className="skeleton-calendar">
        {Array.from({ length: 35 }, (_, index) => <SkeletonBlock key={index} height={28} />)}
      </div>
    </div>
  )
}

function SkeletonHeading({ back, actions = 0 }: { back?: boolean; actions?: number }) {
  return (
    <>
      {back && <SkeletonBlock height={36} width={112} />}
      <div className="page-top">
        <SkeletonBlock height={48} width="min(100%, 250px)" />
        {actions > 0 && (
          <div className="actions">
            {Array.from({ length: actions }, (_, index) => <SkeletonBlock key={index} height={36} width={130} />)}
          </div>
        )}
      </div>
    </>
  )
}

function SkeletonSummary({ count }: { count: number }) {
  return (
    <div className="summary">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="skeleton-stack">
          <SkeletonBlock height={12} width="44%" />
          <SkeletonBlock height={24} width="62%" />
        </div>
      ))}
    </div>
  )
}

export function ProgressResultsSkeleton() {
  return (
    <div className="skeleton-stack">
      <SkeletonSummary count={2} />
      <SkeletonBlock height={24} width={115} />
      <SkeletonPanel height={110} />
    </div>
  )
}

export function PageSkeleton({ pathname }: { pathname: string }) {
  if (/^\/programs\/statistics\/?$/.test(pathname)) {
    return (
      <LoadingRegion label="Загрузка статистики тренировок" className="page-skeleton">
        <SkeletonHeading back />
        <SkeletonPanel height={220} />
      </LoadingRegion>
    )
  }
  const program = /^\/programs\/([^/]+)\/?$/.exec(pathname)?.[1]
  if (program) {
    const paired = program === 'upper-lower'
    return (
      <LoadingRegion label="Загрузка программы" className="page-skeleton">
        <SkeletonHeading back actions={2} />
        <SkeletonBlock height={17} width={162} />
        <SkeletonCards count={paired ? 4 : 3} className={paired ? 'program-grid program-grid-pairs' : 'program-grid'} height={230} />
      </LoadingRegion>
    )
  }

  switch (pathname) {
    case '/':
      return (
        <LoadingRegion label="Загрузка дневника" className="page-skeleton">
          <SkeletonHeading actions={2} />
          <SkeletonBlock height={26} width="min(100%, 320px)" />
          <SkeletonSummary count={4} />
          <div className="columns calendar-layout"><SkeletonCalendar /><SkeletonPanel height={242} /></div>
        </LoadingRegion>
      )
    case '/nutrition':
      return (
        <LoadingRegion label="Загрузка питания" className="page-skeleton">
          <SkeletonHeading />
          <SkeletonCards count={3} />
          <SkeletonPanel height={290} />
          <SkeletonBlock height={24} width={178} />
        </LoadingRegion>
      )
    case '/programs':
      return (
        <LoadingRegion label="Загрузка тренировок" className="page-skeleton">
          <SkeletonHeading />
          <SkeletonCards count={3} />
          <SkeletonBlock height={24} width={192} />
          <SkeletonPanel height={110} />
        </LoadingRegion>
      )
    case '/profile':
      return (
        <LoadingRegion label="Загрузка профиля" className="page-skeleton">
          <SkeletonHeading actions={3} />
          <SkeletonPanel height={164} />
          <SkeletonBlock height={24} width={190} />
          <SkeletonPanel height={88} />
          <SkeletonPanel height={350} />
        </LoadingRegion>
      )
    case '/profile/notes':
    case '/profile/notes/':
      return (
        <LoadingRegion label="Загрузка заметок" className="page-skeleton">
          <SkeletonHeading back />
          <SkeletonCards count={3} className="notes-feed" height={80} />
        </LoadingRegion>
      )
    case '/recovery':
      return (
        <LoadingRegion label="Загрузка восстановления" className="page-skeleton">
          <SkeletonHeading back />
          <div className="columns calendar-layout"><SkeletonCalendar /><SkeletonPanel height={310} /></div>
          <SkeletonBlock height={27} width={132} />
          <SkeletonCards count={2} className="columns recovery-graphs" height={220} />
        </LoadingRegion>
      )
    case '/progress':
      return (
        <LoadingRegion label="Загрузка прогресса" className="page-skeleton">
          <SkeletonHeading back />
          <div className="filters">
            {[1, 2, 3].map((index) => <SkeletonBlock key={index} height={55} width={140} />)}
          </div>
          <ProgressResultsSkeleton />
        </LoadingRegion>
      )
    case '/login':
    case '/register':
      return (
        <LoadingRegion label="Загрузка входа" className="auth-card skeleton-stack">
          <SkeletonBlock height={48} width={215} />
          <SkeletonBlock height={54} />
          <SkeletonBlock height={54} />
          <SkeletonBlock height={36} width={122} />
        </LoadingRegion>
      )
    default:
      return (
        <LoadingRegion label="Загрузка страницы" className="page-skeleton">
          <SkeletonHeading />
          <SkeletonPanel />
        </LoadingRegion>
      )
  }
}
