import { useEffect, useState } from 'react'
import { Button } from '@mantine/core'
import { Link, useSearchParams } from 'react-router-dom'
import { Picker } from '../components/Picker'
import { LoadingRegion } from '../components/Skeleton'
import { ProgressResultsSkeleton } from '../components/PageSkeleton'
import { DayField } from '../components/Forms'
import { DateRangeExport } from '../components/DateRangeExport'
import { metrics, type Metric, type State } from '../domain'
import { formatNumber, formatDate } from '../dates'
import { downloadMarkdown } from '../download'
import { markdownTable, markdownSection } from '../../shared/markdownExport'
import { api, isDesktop, useDiary, useStore, queryRange } from '../store'
import { galleryScreen, prepareGallery } from '../photoDiaryScreen'
export default function ProgressPage() {
  const d = useDiary(),
    [p, setP] = useSearchParams()
  const { ready, error } = useStore()
  useEffect(() => {
    if (!isDesktop || !ready) return
    const idle = window.requestIdleCallback(() => { void galleryScreen.preload() })
    return () => window.cancelIdleCallback(idle)
  }, [ready])
  const gallery = '/progress/gallery' + (p.size ? '?' + p.toString() : '')
  const [exportAnchor, setExportAnchor] = useState<HTMLElement>()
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
  async function exportMeasurements(start: string, end: string) {
    const measurements = ready && start >= from && end <= to
      ? d.measurements.filter(m => m.date >= start && m.date <= end)
      : (await api<State>('state?' + new URLSearchParams({ from: start, to: end, measurementsOnly: '1' }))).measurements
    if (!measurements.length) throw new Error('За этот период замеров нет.')
    const sections = (Object.keys(metrics) as Metric[]).map((key) => {
      const unit = key === 'weight' ? 'кг' : 'см'
      const rows = measurements.flatMap((m) => {
        const value = m.values[key]
        return value === undefined ? [] : [{ date: m.date, value }]
      })
      return markdownSection(metrics[key], [markdownTable([['Дата', (row) => row.date], [`Значение, ${unit}`, (row) => row.value]], rows)])
    }).filter(Boolean)
    downloadMarkdown('Прогресс.md', ['# Прогресс', `Период: ${start} — ${end}. Фактические замеры.`, ...sections].join('\n\n') + '\n')
  }
  return (
    <>
      <Link className="back" to={isDesktop && !p.has('to') ? '/' : '/?date=' + to}>
        ← Дневник
      </Link>
      <div className="page-top">
        <h1>Прогресс</h1>
        <div className="actions">
          <Button variant="default" disabled={!ready} onClick={(event) => setExportAnchor(event.currentTarget)}>Выгрузить прогресс</Button>
          {isDesktop && <Button variant="default" component={Link} className="gallery-link"
            to={gallery} data-bludo-motion="enter"
            onPointerEnter={prepareGallery} onFocus={prepareGallery}>Поза</Button>}
        </div>
      </div>
      {exportAnchor && <DateRangeExport fromDefault={d.profile?.diaryStartedOn ?? d.today} today={d.today}
        title="Выгрузить прогресс" anchor={exportAnchor} close={() => setExportAnchor(undefined)} download={exportMeasurements} />}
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
