import type { MouseEvent } from 'react'
import { STATES, type StateId } from '../model/journey.ts'
import { stateHref } from '../useJourney.ts'

interface Props {
  current: StateId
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
        Демо: сменить состояние
        <svg viewBox="0 0 12 8" width="12" height="8" aria-hidden="true">
          <path d="M1 7l5-5 5 5" fill="none" stroke="currentColor" strokeWidth="2" />
        </svg>
      </button>
      <nav id="demo-states" className="demo-states" popover="auto" aria-label="Состояние заявки">
        <p>Состояние заявки</p>
        {STATES.map((state) => (
          <a
            key={state.id}
            href={stateHref(state.id)}
            aria-current={state.id === current ? 'true' : undefined}
            onClick={(event) => onClick(event, state.id)}
          >
            {state.demoLabel}
          </a>
        ))}
      </nav>
    </aside>
  )
}
