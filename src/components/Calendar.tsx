import { Picker } from './Picker'
import { TextInput } from '@mantine/core'
import { dateValue, formatDate, parseDate, weekday } from '../dates'

const monthFormatter = new Intl.DateTimeFormat('ru-RU', { month: 'long' })
const weekdayFormatter = new Intl.DateTimeFormat('ru-RU', { weekday: 'short', timeZone: 'UTC' })
const months = Array.from({ length: 12 }, (_, month) => ({
  value: String(month),
  label: monthFormatter.format(new Date(2024, month, 1)),
}))
const weekdays = Array.from({ length: 7 }, (_, index) =>
  weekdayFormatter.format(new Date(Date.UTC(2024, 0, index + 1))),
)

export function Calendar({
  date,
  today,
  min,
  marked,
  onSelect,
}: {
  date: string
  today: string
  min?: string
  marked: Set<string>
  onSelect: (value: string) => void
}) {
  const active = parseDate(min && date < min ? min : date)
  const latest = parseDate(today)
  const earliest = min ? parseDate(min) : undefined
  const selectMonth = (year: number, month: number) => {
    const next = dateValue(new Date(year, month, 1))
    onSelect(next > today ? today : min && next < min ? min : next)
  }
  const year = active.getFullYear()
  const month = active.getMonth()
  const start = new Date(year, month, 1)
  const offset = weekday(start)
  const last = new Date(year, month + 1, 0).getDate()
  const rows = Array.from({ length: Math.ceil((offset + last) / 7) }, (_, week) =>
    Array.from({ length: 7 }, (_, weekday) => week * 7 + weekday - offset + 1),
  )
  return (
    <section aria-labelledby="calendar-heading">
      <div className="calendar-toolbar">
        <h2 id="calendar-heading">Календарь</h2>
        <div className="actions calendar-controls">
          <Picker
            name="month"
            label="Месяц"
            data={months.filter(({ value }) =>
              (year !== earliest?.getFullYear() || Number(value) >= earliest.getMonth()) &&
              (year !== latest.getFullYear() || Number(value) <= latest.getMonth()))}
            value={String(month)}
            onChange={(value) => { if (value !== null) selectMonth(year, Number(value)) }}
          />
          <TextInput
            key={year}
            name="year"
            label="Год"
            type="number"
            inputMode="numeric"
            min={earliest?.getFullYear() ?? 1000}
            max={latest.getFullYear()}
            w="6rem"
            defaultValue={year}
            onChange={(event) => event.currentTarget.removeAttribute('aria-invalid')}
            onBlur={(event) => {
              const input = event.currentTarget
              const value = input.valueAsNumber
              if (!Number.isInteger(value) || value < (earliest?.getFullYear() ?? 1000) || value > latest.getFullYear()) input.setAttribute('aria-invalid', 'true')
              else if (value !== year) selectMonth(value, month)
            }}
          />
        </div>
      </div>
      <table className="calendar" aria-labelledby="calendar-heading">
        <thead>
          <tr>
            {weekdays.map((weekday) => (
              <th scope="col" key={weekday}>
                {weekday}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row[0]}>
              {row.map((day) => {
                if (day < 1 || day > last) return <td key={day} />
                const cell = dateValue(new Date(year, month, day))
                if (min && cell < min) return <td key={cell} />
                const hasEntry = marked.has(cell)
                const isToday = cell === today

                return (
                  <td key={cell}>
                    <button
                      type="button"
                      className="calendar-day"
                      disabled={cell > today}
                      aria-pressed={date === cell}
                      aria-current={isToday ? 'date' : undefined}
                      aria-label={`${formatDate(cell)}${hasEntry ? ', есть записи' : ''}`}
                      onClick={() => onSelect(cell)}
                    >
                      <time dateTime={cell}>{day}</time>
                      {(hasEntry || isToday) && (
                        <span className={isToday ? 'calendar-today' : undefined} aria-hidden="true"> ·</span>
                      )}
                    </button>
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}
