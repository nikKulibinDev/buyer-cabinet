import { tidy } from '../model/format.ts'
import { STAGES, stageProgress, type JourneyState, type StageProgress } from '../model/journey.ts'

const PROGRESS_LABEL: Record<StageProgress, string> = {
  done: 'Готово',
  current: 'Сейчас',
  waiting: 'После оплаты',
  next: 'Впереди',
}

/** Путь заявки как труба из пяти отрезков. Стоит отдельно от оплаты: это разные процессы. */
export function Stages({ state }: { state: JourneyState }) {
  return (
    <section className="process" aria-labelledby="process-title">
      <h2 id="process-title">Обработка заявки</h2>
      <ol className="stages">
        {STAGES.map((stage) => {
          const progress = stageProgress(state, stage.id)
          const active = progress === 'current' || progress === 'waiting'
          return (
            <li
              key={stage.id}
              className={`stage stage-${progress}`}
              aria-current={active ? 'step' : undefined}
            >
              <span className="stage-name">{tidy(stage.label)}</span>
              {/* Глазам хватает цвета и толщины отрезка, скринридеру нужен текст у каждого этапа. */}
              <span className={active ? 'stage-progress' : 'visually-hidden'}>
                {PROGRESS_LABEL[progress]}
              </span>
            </li>
          )
        })}
      </ol>
    </section>
  )
}
