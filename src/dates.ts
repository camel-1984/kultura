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

export function formatInputDate(value: string) {
  const [year, month, day] = value.split('-')
  const shortYear = Number(year) >= 1950 && Number(year) <= 2049 ? year.slice(2) : year
  return [day, month, shortYear].join('/')
}

export function maskInputDate(value: string) {
  const digits = value.replace(/\D/g, '').slice(0, 8)
  return [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4)].filter(Boolean).join('/')
}

export function parseInputDate(value: string) {
  const parts = /^(\d{2})\/(\d{2})\/(\d{2}|\d{4})$/.exec(value.trim())
    ?? /^(\d{2})(\d{2})(\d{2}|\d{4})$/.exec(value.trim())
  if (!parts) return ''
  const [, day, month, year] = parts
  const fullYear = year.length === 4 ? year : (Number(year) < 50 ? '20' : '19') + year
  const date = [fullYear, month, day].join('-')
  return isDate(date) ? date : ''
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
