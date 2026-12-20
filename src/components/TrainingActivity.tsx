import { useState, type CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { dayNumber } from '../../shared/calendar'
import { ACCESSORY_ROUTINE_ID } from '../domain'
import { formatDate, formatNumber, parseDate } from '../dates'
import { isDesktop, shiftDate, useDiary, useStore } from '../store'
import { HistoryPeriods } from './HistoryPeriods'
import { useTrainingColor } from '../trainingColors'

const monthLabel = new Intl.DateTimeFormat('ru-RU', { month: 'long', year: 'numeric' })

export function TrainingActivity() {
  const { today, profile, trainingActivity } = useDiary()
  const { ready } = useStore()
  const trainingColor = useTrainingColor()
  const [period, setPeriod] = useState(7)
  const registered = profile?.diaryStartedOn ?? today
  const from = period ? shiftDate(today, 1 - period) : registered
  const months = new Map<string, string[]>()
  const dates = Object.keys(trainingActivity)
    .filter((date) => date >= registered && date >= from && date <= today).sort().reverse()
  const total = period || dayNumber(today) - dayNumber(registered) + 1
  let activeDays = 0
  for (const date of dates) {
    if (trainingActivity[date].some(day => day.dayId !== ACCESSORY_ROUTINE_ID)) activeDays++
    const month = date.slice(0, 7)
    const entries = months.get(month) ?? []
    entries.push(date)
    months.set(month, entries)
  }
  return (
    <section className="panel training-activity" aria-labelledby="training-activity-title">
      <div className="weight-head">
        <div className="weight-heading">
          <h2 id="training-activity-title">Активность</h2>
          {ready && <span className="training-count" aria-live="polite">{formatNumber(activeDays)} из {formatNumber(total)}</span>}
        </div>
        <HistoryPeriods label="Период активности" period={period} disabled={!ready} onChange={setPeriod} />
      </div>
      <div className="training-months">
        {ready && months.size === 0 && <p className="empty">За этот период тренировок нет.</p>}
        {Array.from(months, ([month, dates]) => (
          <section className="training-month" key={month}>
            <h3>{monthLabel.format(parseDate(dates[0]))}</h3>
            <ul className="training-entries">
              {dates.map((date) => {
                const days = trainingActivity[date]
                const main = days.find(day => day.dayId !== ACCESSORY_ROUTINE_ID)
                const extras = days.find(day => day.dayId === ACCESSORY_ROUTINE_ID)
                const mainColor = main && trainingColor(main)
                const extraColor = extras && trainingColor(extras)
                const mark = mainColor && extraColor
                  ? `linear-gradient(to bottom, ${mainColor} 50%, ${extraColor} 50%)`
                  : mainColor ?? extraColor
                return (
                  <li key={date}>
                    <Link className="training-entry" to={'/?date=' + date}
                      style={isDesktop ? { '--training-activity-mark': mark } as CSSProperties : undefined}>
                      <strong>{main?.name}{main && extras && ' + '}{extras?.name}</strong>
                      <time dateTime={date}>{formatDate(date, true)}</time>
                    </Link>
                  </li>
                )
              })}
            </ul>
          </section>
        ))}
      </div>
    </section>
  )
}
