const dayMs = 86_400_000

export const dayNumber = (date: string) => Date.parse(date) / dayMs
export const utcDay = (day: number) => new Date(day * dayMs)
export const dayString = (day: number) => utcDay(day).toISOString().slice(0, 10)

const dateFormatters = new Map<string, Intl.DateTimeFormat>()
const timeFormatters = new Map<string, Intl.DateTimeFormat>()

export function zonedDate(zone: string, now = new Date()) {
  let formatter = dateFormatters.get(zone)
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' })
    dateFormatters.set(zone, formatter)
  }
  return formatter.format(now)
}

export function formatTime(date: Date, timeZone: string) {
  let formatter = timeFormatters.get(timeZone)
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit', timeZone })
    timeFormatters.set(timeZone, formatter)
  }
  return formatter.format(date)
}
