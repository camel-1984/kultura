import { memo, useMemo, useState, type CSSProperties } from 'react'
import { useElementSize } from '@mantine/hooks'
import { formatDate, parseDate } from '../dates'
import { dayNumber, dayString } from '../../shared/calendar'
import { isDesktop, shiftDate, useDiary, useMutation, useStore } from '../store'
import { historyPeriods } from './historyPeriods'

const weekdayLabels = ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс']
const shortDate = new Intl.DateTimeFormat('ru-RU', { day: '2-digit', month: '2-digit' })
const dayLabel = new Intl.DateTimeFormat('ru-RU', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
const monthLabel = new Intl.DateTimeFormat('ru-RU', { month: 'short' })

function weekday(date: Date) {
  return (date.getDay() + 6) % 7
}

function groupWeeks(dates: string[], leading: number, perStrip: number) {
  const weeks = Array.from({ length: Math.ceil((leading + dates.length) / 7) }, (_, index) => {
    const days = dates.slice(Math.max(0, index * 7 - leading), (index + 1) * 7 - leading)
    return { days, padding: index === 0 ? leading : 0, month: days.at(-1)!.slice(0, 7) }
  })
  return Array.from({ length: Math.ceil(weeks.length / perStrip) }, (_, index) =>
    weeks.slice(index * perStrip, (index + 1) * perStrip))
}

export function ActivityCalendar() {
  const { data, ready, error } = useStore()
  const today = data!.today
  const [period, setPeriod] = useState(7)
  const [switched, setSwitched] = useState(false)
  const [selectedDate, setReading] = useState<string>()
  const reading = selectedDate ?? today
  const titleId = 'nutrition-activity-title'
  return (
    <section className="panel nutrition-calendar" aria-labelledby={titleId}>
      <div className="nutrition-calendar-head">
        <div className="nutrition-calendar-heading">
          <h2 id={titleId}>Активность</h2>
          <time className="nutrition-reading" dateTime={reading}>
            {dayLabel.format(parseDate(reading))}

          </time>
        </div>
        <div className="history-periods" role="group" aria-label="Период активности">
          {historyPeriods.map(([days, label]) => (
            <button key={days} disabled={!ready} type="button" data-label={label} aria-pressed={period === days}
              onClick={() => {
                if (days === period) return
                setReading(undefined)
                setSwitched(true)
                setPeriod(days)
              }}>
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>
      <ActivityDays period={period} switched={switched} ready={ready} loading={!ready && !error} onRead={setReading} />
    </section>
  )
}

const ActivityDays = memo(function ActivityDays({ period, switched, ready, loading, onRead }: {
  period: number
  switched: boolean
  ready: boolean
  loading: boolean
  onRead: (date?: string) => void
}) {
  const { today, profile, nutritionDays } = useDiary()
  const mutate = useMutation(true)
  const { ref, width } = useElementSize()
  const [pending, setPending] = useState<{ date: string; completed: boolean }>()
  const [error, setError] = useState('')
  const registered = profile?.diaryStartedOn ?? today
  const first = period ? [shiftDate(today, 1 - period), registered].sort().at(-1)! : registered
  const dates = useMemo(() => {
    const start = dayNumber(first)
    return Array.from({ length: dayNumber(today) - start + 1 }, (_, index) => dayString(start + index))
  }, [first, today])
  const complete = useMemo(() => new Set(nutritionDays), [nutritionDays])
  const quarter = period === 90
  const grouped = period === 0 || period === 365
  const detailed = !grouped && !quarter && period !== 7
  const dateBelow = period === 7 || period === 30
  const compactQuarter = width > 0 && width < 720
  const columns = quarter ? (compactQuarter ? 15 : 30)
    : detailed ? (width < 330 ? 7 : width < 680 ? 10 : 15) : 7
  const leading = weekday(parseDate(first))
  const perStrip = Math.max(1, Math.floor(((width || 1078) - 28) / 19))
  const strips = useMemo(
    () => grouped ? groupWeeks(dates, leading, perStrip) : [],
    [grouped, dates, leading, perStrip],
  )

  async function mark(date: string) {
    if (!ready || pending) return
    const completed = !complete.has(date)
    setPending({ date, completed })
    setError('')
    try {
      await mutate({ kind: 'nutrition-day', date, completed })
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setPending(undefined)
    }
  }

  function renderDay(date: string) {
    const completed = pending?.date === date ? pending.completed : complete.has(date)
    const parsed = parseDate(date)
    return (
      <button key={date} type="button" className="nutrition-day" data-date={date}
        aria-label={formatDate(date)} aria-pressed={ready ? completed : undefined} disabled={!ready}
        aria-current={date === today ? 'date' : undefined}
        onPointerEnter={() => onRead(date)}
        onClick={() => void mark(date)}>
        {!grouped && !quarter && <span className="nutrition-weekday" aria-hidden="true">{weekdayLabels[weekday(parsed)]}</span>}
        <span className={loading ? 'nutrition-mark skeleton-block' : 'nutrition-mark'} aria-hidden="true">{detailed && !dateBelow ? shortDate.format(parsed) : ''}</span>
        {dateBelow && <time className="nutrition-short-date" dateTime={date} aria-hidden="true">{shortDate.format(parsed)}</time>}
      </button>
    )
  }

  return (
    <>
      <div ref={ref} data-switched={switched || undefined} className="nutrition-calendar-chart" aria-busy={loading} role="group" aria-label="Дни выполнения плана"
        onPointerLeave={() => onRead(isDesktop ? undefined : today)}>
        {quarter ? (
          <div key={period} className="nutrition-quarter" data-compact={compactQuarter}
            style={{ '--nutrition-columns': columns } as CSSProperties}>
            {[0, 30, 60].filter((start) => start < dates.length).map((start) => (
              <div className="nutrition-quarter-row" key={dates[start]}>
                <span className="nutrition-quarter-range">
                  {formatDate(dates[start], true)} – {formatDate(dates[Math.min(start + 29, dates.length - 1)], true)}
                </span>
                <div className="nutrition-quarter-days">{dates.slice(start, start + 30).map(renderDay)}</div>
              </div>
            ))}
          </div>
        ) : grouped ? (
          <div key={period} className="nutrition-strips">
            {strips.map((strip) => (
              <div className="nutrition-strip" key={strip[0].days[0]}>
                <div className="nutrition-week nutrition-week-axis" aria-hidden="true">
                  <span />
                  {weekdayLabels.map((label) => <span key={label}>{label}</span>)}
                </div>
                {strip.map(({ days, padding, month }, index) => (
                  <div className="nutrition-week" key={days[0]}>
                    <span className="nutrition-month-slot" aria-hidden="true">
                      {month !== strip[index - 1]?.month && (index > 0 || !strip[1] || strip[1].month === month) &&
                        <span className="nutrition-month">{monthLabel.format(parseDate(month + '-01'))}</span>}
                    </span>
                    {Array.from({ length: padding }, (_, slot) => <span key={slot} aria-hidden="true" />)}
                    {days.map(renderDay)}
                  </div>
                ))}
              </div>
            ))}
          </div>
        ) : (
          <div key={period} className="nutrition-days" data-week={period === 7 || undefined} data-detailed={detailed}
            style={{ '--nutrition-columns': columns } as CSSProperties}>{dates.map(renderDay)}</div>
        )}
      </div>
      {error && <p className="error-line" role="alert">{error}</p>}
    </>
  )
})
