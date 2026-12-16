import { useState, type CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { dayNumber } from '../../shared/calendar'
import { formatDate, formatNumber, parseDate } from '../dates'
import { isDesktop, shiftDate, useDiary, useStore } from '../store'
import { historyPeriods } from './historyPeriods'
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
  for (const date of dates) {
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
          {ready && <span className="training-count" aria-live="polite">{formatNumber(dates.length)} из {formatNumber(total)}</span>}
        </div>
        <div className="history-periods" role="group" aria-label="Период активности">
          {historyPeriods.map(([days, label]) => (
            <button type="button" key={days} data-label={label} aria-pressed={days === period}
              disabled={!ready} onClick={() => setPeriod(days)}><span>{label}</span></button>
          ))}
        </div>
      </div>
      <div className="training-months">
        {ready && months.size === 0 && <p className="empty">За этот период тренировок нет.</p>}
        {Array.from(months, ([month, dates]) => (
          <section className="training-month" key={month}>
            <h3>{monthLabel.format(parseDate(dates[0]))}</h3>
            <ul className="training-entries">
              {dates.flatMap((date) => trainingActivity[date].map((day) => (
                <li key={date + ':' + day.dayId}>
                  <Link className="training-entry" to={'/?date=' + date}
                    style={isDesktop ? { '--training-activity-mark': trainingColor(day) } as CSSProperties : undefined}>
                    <strong>{day.name}</strong>
                    <time dateTime={date}>{formatDate(date, true)}</time>
                  </Link>
                </li>
              )))}
            </ul>
          </section>
        ))}
      </div>
    </section>
  )
}
