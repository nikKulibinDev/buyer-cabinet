import type { MouseEvent } from 'react'
import { STATES, type JourneyState, type StateId } from '../model/journey.ts'
import { stateHref } from '../useJourney.ts'

interface Props {
  current: JourneyState
  onSelect: (id: StateId) => void
}

/** Инструмент проверяющего, а не часть кабинета. */
export function DemoSwitcher({ current, onSelect }: Props) {
  const onClick = (event: MouseEvent, id: StateId) => {
    const opensInNewTab = event.ctrlKey || event.metaKey || event.shiftKey
    if (opensInNewTab) return
    event.preventDefault()
    onSelect(id)
  }

  return (
    <aside aria-label="Демо">
      <button type="button" className="demo-toggle" popoverTarget="demo-states">
        <span className="demo-label">Демо</span>
        {current.demoLabel}
      </button>
      <nav id="demo-states" className="demo-states" popover="auto" aria-label="Состояние заявки">
        <p>Состояние заявки</p>
        {STATES.map((state) => (
          <a
            key={state.id}
            href={stateHref(state.id)}
            aria-current={state === current ? 'true' : undefined}
            onClick={(event) => onClick(event, state.id)}
          >
            {state.demoLabel}
          </a>
        ))}
      </nav>
    </aside>
  )
}
