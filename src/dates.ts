import type { Period } from './domain'

const dateFormatter = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'medium' })
const shortDateFormatter = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short' })
const numberFormatter = new Intl.NumberFormat('ru-RU')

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

export function formatDate(value: string, short = false) {
  return (short ? shortDateFormatter : dateFormatter).format(parseDate(value))
}

export function formatNumber(value: number) {
  return numberFormatter.format(value)
}

export function includesDate(period: Period, date: string) {
  return period.start <= date && (!period.end || date <= period.end)
}

export function latestFirst<T extends { date: string }>(entries: T[]) {
  return [...entries].reverse().sort((left, right) => right.date.localeCompare(left.date))
}
