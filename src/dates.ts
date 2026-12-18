import { zonedDate, type Period } from './domain'

const dateFormatter = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'medium' })
const shortDateFormatter = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short' })
const numberFormatter = new Intl.NumberFormat('ru-RU')
const timeFormatters = new Map<string, Intl.DateTimeFormat>()

export function weekday(date: Date) {
  return (date.getDay() + 6) % 7
}

export function dateValue(date: Date) {
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

export function parseDate(value: string) {
  return new Date(`${value}T12:00:00`)
}

export function isDate(value: string) {
  const date = parseDate(value)
  return !Number.isNaN(date.getTime()) && dateValue(date) === value
}

export function formatInputDate(value: string) {
  return value.split('-').reverse().join('.')
}

export function maskInputDate(value: string) {
  const digits = value.replace(/\D/g, '').slice(0, 8)
  return [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4)].filter(Boolean).join('.')
}

export function parseInputDate(value: string) {
  const parts = /^(\d{2})[./]?(\d{2})[./]?(\d{2}|\d{4})$/.exec(value.trim())
  if (!parts) return ''
  const [, day, month, year] = parts
  const fullYear = year.length === 4 ? year : (Number(year) < 50 ? '20' : '19') + year
  const date = [fullYear, month, day].join('-')
  return isDate(date) ? date : ''
}

export function formatDate(value: string, short = false) {
  return (short ? shortDateFormatter : dateFormatter).format(parseDate(value))
}

function formatTime(date: Date, timeZone: string) {
  let formatter = timeFormatters.get(timeZone)
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit', timeZone })
    timeFormatters.set(timeZone, formatter)
  }
  return formatter.format(date)
}

export function formatTimestamp(value: string, timeZone: string) {
  const date = new Date(value)
  return formatDate(zonedDate(timeZone, date)) + ' · ' + formatTime(date, timeZone)
}

export function formatNoteDate(date: string, createdAt: string | null, timeZone: string) {
  return formatDate(date) + (createdAt ? ' · ' + formatTime(new Date(createdAt), timeZone) : '')
}

export function formatNumber(value: number) {
  return numberFormatter.format(value)
}

export function includesDate(period: Period, date: string) {
  return period.start <= date && (!period.end || date < period.end || (!period.endExclusive && date === period.end))
}
