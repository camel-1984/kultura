import { memo, useMemo, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { useElementSize } from '@mantine/hooks'
import { formatDate, parseDate } from '../dates'
import { dayNumber, dayString } from '../../shared/calendar'
import { shiftDate, useDiary, useMutation, useStore } from '../store'
import { historyPeriods } from './historyPeriods'

const weekdayLabels = ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс']
const shortDate = new Intl.DateTimeFormat('ru-RU', { day: '2-digit', month: '2-digit' })
const dayLabel = new Intl.DateTimeFormat('ru-RU', {
  weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
})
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

export function NutritionCalendar() {
  const { data, ready } = useStore()
  const today = data!.today
  const [period, setPeriod] = useState(7)
  const [switched, setSwitched] = useState(false)
  const [selectedDate, setReading] = useState<string>()
  const reading = selectedDate ?? today
  return (
    <section className="panel nutrition-calendar" aria-labelledby="nutrition-calendar-title">
      <div className="nutrition-calendar-head">
        <div className="nutrition-calendar-heading">
          <h2 id="nutrition-calendar-title">Календарь</h2>
          <time className="nutrition-reading" dateTime={reading}>
            {reading === today && 'Сегодня · '}{dayLabel.format(parseDate(reading))}
          </time>
        </div>
        <div className="history-periods" role="group" aria-label="Период календаря">
          {historyPeriods.map(([days, label]) => (
            <button key={days} disabled={!ready} type="button" aria-pressed={period === days}
              onClick={() => {
                if (days === period) return
                setReading(undefined)
                setSwitched(true)
                setPeriod(days)
              }}>
              {label}
            </button>
          ))}
        </div>
      </div>
      <NutritionDays period={period} switched={switched} ready={ready} onRead={setReading} />
    </section>
  )
}

const NutritionDays = memo(function NutritionDays({ period, switched, ready, onRead }: {
  period: number
  switched: boolean
  ready: boolean
  onRead: (date: string) => void
}) {
  const { today, profile, nutritionDays } = useDiary()
  const mutate = useMutation(true)
  const { ref, width } = useElementSize()
  const [focused, setFocused] = useState<string>()
  const [pending, setPending] = useState<{ date: string; completed: boolean }>()
  const [error, setError] = useState('')
  const registered = profile?.diaryStartedOn ?? today
  const firstMark = nutritionDays[0] ?? today
  const first = period ? shiftDate(today, 1 - period) : [firstMark, registered, today].sort()[0]
  const dates = useMemo(() => {
    const start = dayNumber(first)
    return Array.from({ length: dayNumber(today) - start + 1 }, (_, index) => dayString(start + index))
  }, [first, today])
  const complete = useMemo(() => new Set(nutritionDays), [nutritionDays])
  const quarter = period === 90
  const grouped = dates.length > 31 && !quarter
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
  const tabDate = focused && focused >= first && focused <= today ? focused : today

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

  function moveFocus(event: KeyboardEvent<HTMLDivElement>) {
    if (!(event.target instanceof HTMLButtonElement)) return
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    const index = dates.indexOf(event.target.dataset.date ?? '')
    if (index < 0) return
    const step = grouped ? 7 : 1
    const row = (index + leading) % 7
    const offsets: Record<string, number> = { ArrowLeft: -step, ArrowRight: step }
    if (grouped && row > 0) offsets.ArrowUp = -1
    if (grouped && row < 6) offsets.ArrowDown = 1
    if (detailed || quarter) {
      offsets.ArrowUp = -columns
      offsets.ArrowDown = columns
    }
    const next = event.key === 'Home' ? 0
      : event.key === 'End' ? dates.length - 1
        : index + (offsets[event.key] ?? 0)
    if (next === index || next < 0 || next >= dates.length) return
    event.preventDefault()
    event.currentTarget.querySelector<HTMLButtonElement>(`[data-date="${dates[next]}"]`)?.focus()
  }

  function renderDay(date: string) {
    const completed = pending?.date === date ? pending.completed : complete.has(date)
    const parsed = parseDate(date)
    return (
      <button key={date} type="button" className="nutrition-day" data-date={date}
        aria-label={dayLabel.format(parsed)} aria-pressed={ready ? completed : undefined} disabled={!ready}
        aria-current={date === today ? 'date' : undefined} tabIndex={date === tabDate ? 0 : -1}
        onPointerEnter={() => onRead(date)}
        onFocus={() => { onRead(date); setFocused(date) }} onClick={() => void mark(date)}>
        {!grouped && !quarter && <span className="nutrition-weekday" aria-hidden="true">{weekdayLabels[weekday(parsed)]}</span>}
        <span className="nutrition-mark" aria-hidden="true">{detailed && !dateBelow ? shortDate.format(parsed) : ''}</span>
        {dateBelow && <time className="nutrition-short-date" dateTime={date} aria-hidden="true">{shortDate.format(parsed)}</time>}
      </button>
    )
  }

  return (
    <>
      <div ref={ref} data-switched={switched || undefined} className="nutrition-calendar-chart" aria-busy={!ready} role="group" aria-label="Дни выполнения плана"
        onKeyDown={moveFocus} onPointerLeave={() => onRead(tabDate)}>
        {quarter ? (
          <div key={period} className="nutrition-quarter" data-compact={compactQuarter}
            style={{ '--nutrition-columns': columns } as CSSProperties}>
            {[0, 30, 60].map((start) => (
              <div className="nutrition-quarter-row" key={dates[start]}>
                <span className="nutrition-quarter-range">
                  {formatDate(dates[start], true)} – {formatDate(dates[start + 29], true)}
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
          <div key={period} className="nutrition-days" data-detailed={detailed}
            style={{ '--nutrition-columns': columns } as CSSProperties}>{dates.map(renderDay)}</div>
        )}
      </div>
      {error && <p className="error-line" role="alert">{error}</p>}
    </>
  )
})
