import { NativeSelect, TextInput } from '@mantine/core'
import { dateValue, formatDate, parseDate } from '../dates'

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
  marked,
  onSelect,
}: {
  date: string
  today: string
  marked: Set<string>
  onSelect: (value: string) => void
}) {
  const active = parseDate(date)
  const year = active.getFullYear()
  const month = active.getMonth()
  const start = new Date(year, month, 1)
  const offset = (start.getDay() + 6) % 7
  const last = new Date(year, month + 1, 0).getDate()
  const rows = Array.from({ length: Math.ceil((offset + last) / 7) }, (_, week) =>
    Array.from({ length: 7 }, (_, weekday) => week * 7 + weekday - offset + 1),
  )
  return (
    <section aria-labelledby="calendar-heading">
      <div className="calendar-toolbar">
        <h2 id="calendar-heading">Календарь</h2>
        <div className="actions calendar-controls">
          <NativeSelect
            name="month"
            label="Месяц"
            data={months}
            value={String(month)}
            onChange={(event) => onSelect(dateValue(new Date(year, Number(event.currentTarget.value), 1)))}
          />
          <TextInput
            key={year}
            name="year"
            label="Год"
            type="number"
            inputMode="numeric"
            min={1000}
            max={9999}
            w="6rem"
            defaultValue={year}
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.currentTarget.blur()
            }}
            onBlur={(event) => {
              const value = event.currentTarget.valueAsNumber
              if (Number.isInteger(value) && value >= 1000 && value <= 9999 && value !== year)
                onSelect(dateValue(new Date(value, month, 1)))
              else event.currentTarget.value = String(year)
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
                const hasEntry = marked.has(cell)
                const isToday = cell === today

                return (
                  <td key={cell}>
                    <button
                      type="button"
                      className="calendar-day"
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
