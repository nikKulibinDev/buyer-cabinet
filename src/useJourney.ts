import { useCallback, useEffect, useState } from 'react'
import { flushSync } from 'react-dom'
import { getState, type JourneyState, type StateId } from './model/journey.ts'

const read = () => getState(new URLSearchParams(window.location.search).get('state'))

export const stateHref = (id: StateId) => `?state=${id}`

/** Состояние заявки живёт в адресе: им можно поделиться, и работает кнопка «Назад». */
export function useJourney(): [JourneyState, (id: StateId) => void] {
  const [state, setState] = useState(read)

  useEffect(() => {
    const onPopState = () => setState(read())
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  const go = useCallback((id: StateId) => {
    if (read().id === id && window.location.search) return
    window.history.pushState(null, '', stateHref(id))
    const update = () => setState(getState(id))
    if (document.startViewTransition) {
      document.startViewTransition(() => flushSync(update))
    } else {
      update()
    }
  }, [])

  return [state, go]
}
