import { useState } from 'react'
import { Link } from 'react-router-dom'
import { stageLabels, type NutritionStage, type Stage } from '../domain'
import { useDiary } from '../store'
import { PeriodEditor } from '../components/PeriodEditor'
import { formatDate } from '../dates'
export function NutritionPage() {
  const d = useDiary()
  const [edit, setEdit] = useState<{ stage: Stage; entry?: NutritionStage }>()
  return (
    <>
      <h1>Питание</h1>
      <div className="catalog">
        {d.options.map((s) => (
          <button className="tile" key={s} onClick={() => setEdit({ stage: s })}>
            {stageLabels[s]}
          </button>
        ))}
      </div>
      <section>
        <h2>История этапов</h2>
        {!d.stages.length && <p className="empty">История питания пока пуста.</p>}
        <ul className="rows">
          {d.stages.map((s) => (
            <li key={s.id}>
              <div>
                <h3>{stageLabels[s.stage]}</h3>
                <Link to={'/?date=' + s.start}>
                  {formatDate(s.start)} · {s.end ? formatDate(s.end) : 'по настоящее время'}
                </Link>
                <p>
                  {s.kcal} ккал · Б {s.protein} г · Ж {s.fatGrams} г · У {s.carbs} г
                </p>
                <small>
                  Цель {s.weight} кг{s.fat !== null && ' · ' + s.fat + '% жира'}
                  {s.targetDate && ' к ' + formatDate(s.targetDate)}
                </small>
                {d.stageWeights[s.id] && (
                  <p>
                    Вес за период: {d.stageWeights[s.id].first} → {d.stageWeights[s.id].last} кг
                  </p>
                )}
              </div>
              <button className="text-action" onClick={() => setEdit({ stage: s.stage, entry: s })}>
                Изменить
              </button>
            </li>
          ))}
        </ul>
      </section>
      {edit && (
        <PeriodEditor kind="stage" choice={edit.stage} entry={edit.entry} close={() => setEdit(undefined)} />
      )}
    </>
  )
}
