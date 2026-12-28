import { statusCopy } from '../model/copy.ts'
import { tidy } from '../model/format.ts'
import type { Decision } from '../model/decision.ts'
import type { JourneyState } from '../model/journey.ts'
import type { Order } from '../model/order.ts'

interface Props {
  state: JourneyState
  order: Order
  onDecide: (decision: Decision) => void
}

export function StatusCard({ state, order, onDecide }: Props) {
  const copy = statusCopy(state, order)

  return (
    <section className="card status" aria-labelledby="status-title">
      <div aria-live="polite">
        <h2 id="status-title">{tidy(copy.headline)}</h2>
        <p>{tidy(copy.now)}</p>
        <p className="status-next">
          <b>Что дальше.</b> {tidy(copy.next)}
        </p>
      </div>

      <div className={`action action-${state.action}`}>
        <p>{tidy(copy.action)}</p>
        {state.choices.length > 0 && (
          <div className="action-buttons">
            {state.choices.map((choice, index) => (
              <button
                key={choice.decision}
                type="button"
                className={
                  state.action === 'required' && index === 0 ? 'button button-main' : 'button'
                }
                onClick={() => onDecide(choice.decision)}
              >
                {choice.label}
              </button>
            ))}
          </div>
        )}
      </div>
    </section>
  )
}
