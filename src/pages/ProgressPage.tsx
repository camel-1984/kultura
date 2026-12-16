import { Link, useSearchParams } from 'react-router-dom'
import { Picker } from '../components/Picker'
import { LoadingRegion } from '../components/Skeleton'
import { ProgressResultsSkeleton } from '../components/PageSkeleton'
import { DayField } from '../components/Forms'
import { metrics, type Metric } from '../domain'
import { formatNumber, formatDate } from '../dates'
import { isDesktop, useDiary, useStore, queryRange } from '../store'
export default function ProgressPage() {
  const d = useDiary(),
    [p, setP] = useSearchParams()
  const { ready, error } = useStore()
  const metric = (Object.hasOwn(metrics, p.get('metric') ?? '') ? p.get('metric') : 'weight') as Metric
  const { from, to } = queryRange('/progress', p.toString(), d.today, d.profile?.diaryStartedOn)
  function set(k: string, v: string) {
    if (v) {
      const next = new URLSearchParams(p)
      next.set(k, v)
      setP(next)
    }
  }
  const series = ready ? d.measurements.filter(
    (m) => m.date >= from && m.date <= to && m.values[metric] !== undefined,
  ) : []
  const last = series.at(-1)?.values[metric],
    first = series[0]?.values[metric]
  const unit = metric === 'weight' ? 'кг' : 'см'
  return (
    <>
      <Link className="back" to={isDesktop && !p.has('to') ? '/' : '/?date=' + to}>
        ← Дневник
      </Link>
      <h1>Прогресс</h1>
      <div className="panel progress-filters">
        <Picker
          label="Показатель"
          optionsClassName="progress-metric-options"
          withScrollArea={false}
          value={metric}
          onChange={(value) => { if (value) set('metric', value) }}
          data={Object.entries(metrics).map(([value, label]) => ({ value, label }))}
        />
        <DayField
          key={'from:' + from}
          name="from"
          label="Начало"
          value={from}
          min={d.profile?.diaryStartedOn ?? undefined}
          max={to}
          required
          onCommit={(date) => {
            if (date !== from) set('from', date)
          }}
        />
        <DayField
          key={'to:' + to}
          name="to"
          label="Конец"
          value={to}
          max={d.today}
          min={from}
          required
          onCommit={(date) => {
            if (date !== to) set('to', date)
          }}
        />
      </div>
      {!ready ? (!error && (
        <LoadingRegion label="Загрузка замеров прогресса">
          <ProgressResultsSkeleton />
        </LoadingRegion>
      )) : (
        <>
          <dl className="summary progress-summary">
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
          </dl>
          <section className="progress-history">
            <h2 className="history-title">Замеры</h2>
            {!series.length && <p className="empty">За этот период замеров нет.</p>}
            <ul className="rows progress-rows">
              {[...series].reverse().map((m) => (
                <li key={m.id}>
                  <time dateTime={m.date}>{formatDate(m.date)}</time>
                  <strong>
                    {formatNumber(m.values[metric]!)} {unit}
                  </strong>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </>
  )
}
