import { Link, useSearchParams } from 'react-router-dom'
import { NativeSelect, TextInput } from '@mantine/core'
import { metrics, type Metric } from '../domain'
import { formatNumber, formatDate } from '../dates'
import { useDiary, queryRange } from '../store'
export default function ProgressPage() {
  const d = useDiary(),
    [p, setP] = useSearchParams()
  const metric = (Object.hasOwn(metrics, p.get('metric') ?? '') ? p.get('metric') : 'weight') as Metric
  const { from, to } = queryRange('/progress', p.toString(), d.today)
  function set(k: string, v: string) {
    if (v) {
      const next = new URLSearchParams(p)
      next.set(k, v)
      setP(next)
    }
  }
  const series = d.measurements.filter(
    (m) => m.date >= from && m.date <= to && m.values[metric] !== undefined,
  )
  const last = series.at(-1)?.values[metric],
    first = series[0]?.values[metric]
  const unit = metric === 'weight' ? 'кг' : 'см'
  const workouts = d.workouts.filter((w) => w.date >= from && w.date <= to).length
  const days = (Date.parse(to) - Date.parse(from)) / 86400000 + 1
  return (
    <>
      <Link className="back" to={'/?date=' + to}>
        ← Дневник
      </Link>
      <h1>Прогресс</h1>
      <div className="filters">
        <NativeSelect
          label="Показатель"
          value={metric}
          onChange={(e) => set('metric', e.target.value)}
          data={Object.entries(metrics).map(([value, label]) => ({ value, label }))}
        />
        <TextInput
          label="С"
          type="date"
          value={from}
          max={to}
          onChange={(e) => set('from', e.target.value)}
        />
        <TextInput label="По" type="date" value={to} min={from} onChange={(e) => set('to', e.target.value)} />
      </div>
      <dl className="summary">
        <div>
          <dt>Последний замер</dt>
          <dd>{last === undefined ? 'Нет замеров' : formatNumber(last) + ' ' + unit}</dd>
        </div>
        <div>
          <dt>Изменение</dt>
          <dd>
            {series.length < 2
              ? 'Недостаточно замеров'
              : (last! > first! ? '+' : '') + formatNumber(last! - first!) + ' ' + unit}
          </dd>
        </div>
        <div>
          <dt>Тренировки</dt>
          <dd>
            {workouts} · {formatNumber(Math.round(((workouts * 7) / days) * 10) / 10)} в неделю
          </dd>
        </div>
      </dl>
      <section>
        <h2>История замеров</h2>
        {!series.length && <p className="empty">За этот период замеров нет.</p>}
        <ul className="rows">
          {[...series].reverse().map((m) => (
            <li key={m.id}>
              <Link to={'/?date=' + m.date}>{formatDate(m.date)}</Link>
              <strong>
                {formatNumber(m.values[metric]!)} {unit}
              </strong>
            </li>
          ))}
        </ul>
      </section>
    </>
  )
}
