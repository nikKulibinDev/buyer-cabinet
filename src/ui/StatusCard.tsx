import { statusCopy } from '../model/copy.ts'
import {
  STAGES,
  stageProgress,
  type JourneyState,
  type StageProgress,
  type StateId,
} from '../model/journey.ts'
import type { Order } from '../model/order.ts'

interface Props {
  state: JourneyState
  order: Order
  onChoose: (id: StateId) => void
}

const PROGRESS_LABEL: Record<StageProgress, string> = {
  done: 'Готово',
  current: 'Сейчас',
  waiting: 'После оплаты',
  next: 'Впереди',
}

export function StatusCard({ state, order, onChoose }: Props) {
  const copy = statusCopy(state, order)

  return (
    <section className="card status" aria-labelledby="status-title">
      <div className="status-text" aria-live="polite">
        <h2 id="status-title">{copy.headline}</h2>
        <p className="status-now">{copy.now}</p>
        <p className="status-next">
          <b>Что дальше.</b> {copy.next}
        </p>
      </div>

      <div className={`action action-${state.action}`}>
        <p>{copy.action}</p>
        {state.choices.length > 0 && (
          <div className="action-buttons">
            {state.choices.map((choice, index) => (
              <button
                key={choice.to}
                type="button"
                className={
                  state.action === 'required' && index === 0 ? 'button button-main' : 'button'
                }
                onClick={() => onChoose(choice.to)}
              >
                {choice.label}
              </button>
            ))}
          </div>
        )}
      </div>

      <ol className="stages" aria-label="Этапы обработки заявки">
        {STAGES.map((stage) => {
          const progress = stageProgress(state, stage.id)
          return (
            <li
              key={stage.id}
              className={`stage stage-${progress}`}
              aria-current={progress === 'current' || progress === 'waiting' ? 'step' : undefined}
            >
              <span className="stage-name">{stage.label}</span>
              <span className="stage-progress">{PROGRESS_LABEL[progress]}</span>
            </li>
          )
        })}
      </ol>
    </section>
  )
}
