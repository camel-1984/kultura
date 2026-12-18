import { memo, type ReactNode } from 'react'
import { formatNumber, includesDate } from '../dates'
import { metrics, stageLabels, supplementCovers, displaySupplementDose, supplementUnitLabels, type Metric, type State } from '../domain'
import type { ChronologyDay } from './chronologyData'

function Detail({ title, children }: { title: string; children: ReactNode }) {
  return <article className="chronology-detail"><h3>{title}</h3>{children}</article>
}

function NoData({ children }: { children: ReactNode }) {
  return <p className="chronology-no-data">{children}</p>
}

function sleepLabel(value: number) {
  const minutes = Math.round(value * 60)
  return Math.floor(minutes / 60) + ' ч.' + (minutes % 60 ? ' ' + minutes % 60 + ' мин.' : '')
}

export const ChronologyDetail = memo(function ChronologyDetail({ day, date, diary, week }: {
  day: ChronologyDay
  date: string
  diary: State
  week?: { workouts: number; nutrition: number }
}) {
  const stage = diary.stages.find((period) => includesDate(period, date))
  const period = diary.periods.find((period) => includesDate(period, date))
  const program = diary.programs.find(({ id }) => id === period?.programId)
  const supplements = diary.habits.filter((habit) => habit.kind === 'supplement' &&
    (supplementCovers(habit, date) || day.recovery?.checks.includes(habit.id) ||
      day.overrides.some((entry) => entry.habit === habit.id)))
  const recovery = day.recovery
  const { sleepMedian, stepsMedian, mass } = day.insights ?? {}
  const roundedChange = mass ? Math.sign(mass.change) * Math.round(Math.abs(mass.change) * 10) / 10 : 0
  const recoveryRecorded = recovery && (recovery.sleep !== null || recovery.steps !== null || recovery.note)

  return (
    <div className="chronology-day">
      <Detail title="Тренировки">
        {day.workouts.length ? day.workouts.map((workout) => (
          <div key={workout.id}>
            <strong>{diary.days.find((item) => item.id === workout.dayId)?.name ?? 'Тренировка'}</strong>
            {workout.rating !== null && <span className="chronology-secondary"> · {workout.rating}/4</span>}
            {workout.note && <p className="chronology-note">{workout.note}</p>}
          </div>
        )) : <NoData>Тренировок нет</NoData>}
        {program && period && <div className="chronology-program-note">
          <strong>{program.name}</strong>
          <p className="chronology-secondary">{period.days} дн./нед. · {period.minutes} мин.</p>
        </div>}
      </Detail>
      <Detail title="Замеры">
        {day.measurements.length ? day.measurements.map((measurement) => (
          <div key={measurement.id}>
            <dl className="chronology-values">
              {(Object.keys(metrics) as Metric[]).map((metric) => {
                const value = measurement.values[metric]
                return value === undefined ? null : <div key={metric}><dt>{metrics[metric]}</dt>
                  <dd>{formatNumber(value) + (metric === 'weight' ? '\u00a0кг' : '\u00a0см')}</dd></div>
              })}
            </dl>
            {measurement.note && <p className="chronology-note">{measurement.note}</p>}
          </div>
        )) : <NoData>Замеров нет</NoData>}
      </Detail>
      <Detail title="Питание">
        {stage && <><strong>{stageLabels[stage.stage]}</strong>
          <p className="chronology-secondary">Цель этапа · {formatNumber(stage.kcal)} ккал · Б {stage.protein} · Ж {stage.fatGrams} · У {stage.carbs} г</p>
        </>}
        {day.complete ? <p className="chronology-complete"><span aria-hidden="true">✓</span> План выполнен</p> :
          <NoData>Нет отметки за день</NoData>}
      </Detail>
      <Detail title="Восстановление">
        {recoveryRecorded ? <>
          {(recovery.sleep !== null || recovery.steps !== null) && <dl className="chronology-values">
            {recovery.sleep !== null && <div><dt>Сон</dt><dd>{sleepLabel(recovery.sleep)}</dd></div>}
            {recovery.steps !== null && <div><dt>Шаги</dt><dd>{formatNumber(recovery.steps)} шт.</dd></div>}
          </dl>}
          {recovery.note && <p className="chronology-note">{recovery.note}</p>}
        </> : <NoData>Нет записей</NoData>}
      </Detail>
      <Detail title="Добавки">
        {supplements.length ? <ul className="chronology-supplements">{supplements.map((habit) => {
          const override = day.overrides.find((entry) => entry.habit === habit.id)
          const status = override ? (override.taken ? 'Принято' : 'Пропущено') :
            recovery?.checks.includes(habit.id) ? 'Принято' : ''
          const displayed = override?.taken && override.unit ? displaySupplementDose({ dose: override.dose, unit: override.unit }) : null
          const quantity = displayed && displayed.dose !== null ? ` · ${formatNumber(displayed.dose)} ${supplementUnitLabels[displayed.unit]}` : ''
          return <li key={habit.id}><strong>{habit.name}{quantity}</strong>{status && <span>{status}</span>}</li>
        })}</ul> : <NoData>Добавок нет</NoData>}
      </Detail>
      <Detail title="За 7 дней">
        {week ? <dl className="chronology-values">
          <div><dt>Тренировки</dt><dd>{formatNumber(week.workouts)}</dd></div>
          <div><dt>План питания выполнен</dt><dd>{formatNumber(week.nutrition)} дн.</dd></div>
        </dl> : <NoData>Нет данных за весь период</NoData>}
      </Detail>
      <Detail title="Медианы за 30 дней">
        {sleepMedian !== undefined || stepsMedian !== undefined ? <dl className="chronology-values">
          {sleepMedian !== undefined && <div><dt>Сон</dt><dd>{sleepLabel(sleepMedian)}</dd></div>}
          {stepsMedian !== undefined && <div><dt>Шаги</dt><dd>{formatNumber(Math.round(stepsMedian))} шт.</dd></div>}
        </dl> : <NoData>Мало записей сна и шагов</NoData>}
      </Detail>
      <Detail title="Тренд массы за 30 дней">
        {mass ? <dl className="chronology-values">
          <div><dt>Медиана за 15 дней</dt><dd>{formatNumber(Math.round(mass.median * 10) / 10)} кг</dd></div>
          <div><dt>К предыдущим 15 дням</dt><dd>{roundedChange > 0 ? '+' : roundedChange < 0 ? '−' : ''}
            {formatNumber(Math.abs(roundedChange))} кг</dd></div>
        </dl> : <NoData>Мало замеров массы</NoData>}
      </Detail>
    </div>
  )
})
