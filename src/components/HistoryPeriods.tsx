const historyPeriods = [
  [7, '7 дней'],
  [30, '30 дней'],
  [90, '90 дней'],
  [365, '365 дней'],
  [0, 'Всё время'],
] as const

export function HistoryPeriods({ label, period, disabled, onChange }: {
  label: string
  period: number
  disabled?: boolean
  onChange: (days: number) => void
}) {
  return (
    <div className="history-periods" role="group" aria-label={label}>
      {historyPeriods.map(([days, title]) => (
        <button key={days} type="button" disabled={disabled} data-label={title} aria-pressed={period === days}
          onClick={() => onChange(days)}>
          <span>{title}</span>
        </button>
      ))}
    </div>
  )
}
