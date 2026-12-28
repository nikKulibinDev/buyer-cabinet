import { useEffect, useRef, type MouseEvent } from 'react'
import { STATES, type StateId } from '../model/journey.ts'
import { stateHref } from '../useJourney.ts'

interface Props {
  current: StateId
  onSelect: (id: StateId) => void
}

/** Инструмент проверяющего, а не часть кабинета: поэтому вынесен за страницу и другого цвета. */
export function DemoBar({ current, onSelect }: Props) {
  const list = useRef<HTMLDivElement>(null)

  // На телефоне лента прокручивается: держим выбранное состояние в поле зрения.
  useEffect(() => {
    const box = list.current
    const active = box?.querySelector<HTMLElement>('[aria-current]')
    if (!box || !active) return
    box.scrollTo({
      left: active.offsetLeft - (box.clientWidth - active.offsetWidth) / 2,
      behavior: 'smooth',
    })
  }, [current])

  const onClick = (event: MouseEvent, id: StateId) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey) return
    event.preventDefault()
    onSelect(id)
  }

  return (
    <nav className="demo" aria-label="Демо: состояние заявки">
      <span className="demo-title">Демо: состояние заявки</span>
      <div className="demo-list" ref={list}>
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
      </div>
    </nav>
  )
}
