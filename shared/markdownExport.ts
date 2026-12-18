export function markdownCell(value: unknown) {
  if (value === null || value === undefined || value === '') return '—'
  const text = typeof value === 'number' ? String(value).replace('.', ',') : String(value)
  return text.replaceAll('\\', '\\\\').replaceAll('|', '\\|')
    .replaceAll('<', '\\<').replaceAll('>', '\\>').replaceAll('\r\n', '\n').replaceAll('\n', ' · ')
}

export function markdownTable<T>(columns: [string, (row: T) => unknown][], entries: T[]) {
  if (!entries.length) return ''
  const line = (values: unknown[]) => '| ' + values.map(markdownCell).join(' | ') + ' |'
  return [line(columns.map(([title]) => title)), line(columns.map(() => '---')),
    ...entries.map((row) => line(columns.map(([, value]) => value(row))))].join('\n')
}

export function markdownSection(title: string, parts: string[], level = 2) {
  const content = parts.filter(Boolean)
  return content.length ? ['#'.repeat(level) + ' ' + title, ...content].join('\n\n') : ''
}

export function markdownText(text: string) {
  if (!text.trim()) return ''
  const fence = '`'.repeat(Math.max(3, ...Array.from(text.matchAll(/`+/g), ([run]) => run.length + 1)))
  return `${fence}text\n${text}\n${fence}`
}

export function markdownNoteDate(date: string, createdAt: string | null, zone: string) {
  if (!createdAt) return date
  const time = new Intl.DateTimeFormat('ru-RU', { timeZone: zone, hour: '2-digit', minute: '2-digit' }).format(new Date(createdAt))
  return `${date} · ${time}`
}
