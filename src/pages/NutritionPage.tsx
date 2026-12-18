import { EditButton } from '../components/EditButton'
import { useEffect, useState } from 'react'
import { Button } from '@mantine/core'
import { Link } from 'react-router-dom'
import { stageLabels, type NutritionStage, type Stage } from '../domain'
import { isDesktop, useDiary, useStore } from '../store'
import { bludoScreen, prepareBludo } from '../photoDiaryScreen'
import { PeriodEditor } from '../components/PeriodEditor'
import { ActivityCalendar } from '../components/ActivityCalendar'
import { formatDate, formatNumber } from '../dates'
export function NutritionPage() {
  const d = useDiary()
  const { ready } = useStore()
  const [edit, setEdit] = useState<{ stage: Stage; entry?: NutritionStage; anchor: HTMLElement }>()
  useEffect(() => {
    if (!isDesktop || !ready) return
    const idle = window.requestIdleCallback(() => { void bludoScreen.preload() })
    return () => window.cancelIdleCallback(idle)
  }, [ready])
  return (
    <>
      <div className="page-top">
        <h1 tabIndex={-1}>Питание</h1>
        {isDesktop && <Button component={Link} to="/nutrition/bludo" data-bludo-motion="enter" className="bludo-link" variant="default"
          onPointerEnter={prepareBludo} onFocus={prepareBludo}>Блюдо</Button>}
      </div>
      <div className="catalog">
        {d.options.map((s) => (
          <button className="tile" disabled={!ready} key={s} onClick={(e) => setEdit({ stage: s, anchor: e.currentTarget })}>
            {stageLabels[s]}
          </button>
        ))}
      </div>
      <ActivityCalendar />
      <section>
        <h2 className="history-title">История этапов</h2>
        {!d.stages.length && <p className="empty">История питания пока пуста.</p>}
        <ul className="rows">
          {d.stages.map((s) => (
            <li key={s.id}>
              <div>
                <h3>{stageLabels[s.stage]}</h3>
                <span className="muted">
                  {formatDate(s.start)} · {s.end ? formatDate(s.end) : 'по настоящее время'}
                </span>
                <p>
                  {s.kcal} ккал · Б {s.protein} г · Ж {s.fatGrams} г · У {s.carbs} г
                </p>
                <small>
                  Цель {formatNumber(s.weight)} кг{s.fat !== null && ' · ' + formatNumber(s.fat) + '% жира'}
                  {s.targetDate && ' к ' + formatDate(s.targetDate)}
                  {s.weeklyRate !== null && ' · ' + (s.weeklyRate > 0 ? '+' : '') + formatNumber(s.weeklyRate) + ' кг/нед.'}
                </small>
                {d.stageWeights[s.id] && (
                  <p>
                    Масса за период: {formatNumber(d.stageWeights[s.id].first)} → {formatNumber(d.stageWeights[s.id].last)} кг
                  </p>
                )}
              </div>
              <EditButton disabled={!ready} onClick={(e) => setEdit({ stage: s.stage, entry: s, anchor: e.currentTarget })} />
            </li>
          ))}
        </ul>
      </section>
      {edit && (
        <PeriodEditor kind="stage" choice={edit.stage} entry={edit.entry} anchor={edit.anchor} close={() => setEdit(undefined)} />
      )}
    </>
  )
}
