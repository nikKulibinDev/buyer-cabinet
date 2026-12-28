import { useCallback, useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import {
  hasApi,
  openOrder,
  RequestRefused,
  sendDecision,
  sendDemoState,
  type ServerOrder,
} from './api.ts'
import { DECISIONS, type Decision } from './model/decision.ts'
import { getState, STATES, type JourneyState, type StateId } from './model/journey.ts'
import { staticOrder, type Order } from './model/order.ts'

const urlState = () => new URLSearchParams(window.location.search).get('state')

export const stateHref = (id: StateId) => `?state=${id}`

/**
 * static — адрес API не задан, работаем на данных из сборки;
 * loading — первый запрос к серверу;
 * online — заявка пришла с сервера;
 * offline — сервер не ответил, показываем те же данные из сборки.
 */
export type Connection = 'static' | 'loading' | 'online' | 'offline'

export interface Journey {
  state: JourneyState
  order: Order
  connection: Connection
  busy: boolean
  /** Почему сервер отклонил последнее действие. */
  refusal: string
  decide: (decision: Decision) => void
  setDemoState: (id: StateId) => void
  retry: () => void
}

function animate(update: () => void) {
  if (!document.startViewTransition) return update()
  // Браузер вправе пропустить анимацию, например в скрытой вкладке. Экран обновится всё равно.
  document.startViewTransition(() => flushSync(update)).ready.catch(() => {})
}

/** Состояние заявки повторяется в адресе: им можно поделиться, и работает кнопка «Назад». */
export function useJourney(): Journey {
  const [state, setState] = useState(() => getState(urlState()))
  const [order, setOrder] = useState(staticOrder)
  const [connection, setConnection] = useState<Connection>(hasApi ? 'loading' : 'static')
  const [busy, setBusy] = useState(false)
  const [refusal, setRefusal] = useState('')

  // Запросы идут строго по очереди: ответы на быстрые нажатия не обгонят друг друга.
  const queue = useRef<Promise<void>>(Promise.resolve())
  // Запросу из очереди нужны значения на момент ответа, а не на момент нажатия.
  const isOnline = useRef(false)
  const queuedRequests = useRef(0)
  const shownState = useRef(state.id)

  const show = useCallback((id: StateId, nextOrder: Order, nextConnection: Connection) => {
    isOnline.current = nextConnection === 'online'
    shownState.current = id
    animate(() => {
      setState(getState(id))
      setOrder(nextOrder)
      setConnection(nextConnection)
    })
  }, [])

  const showFromServer = useCallback(
    (result: ServerOrder) => {
      window.history.replaceState({ fromServer: true }, '', stateHref(result.state))
      show(result.state, result.order, 'online')
    },
    [show],
  )

  const showOffline = useCallback(
    (id: StateId) => {
      window.history.replaceState(null, '', stateHref(id))
      show(id, staticOrder, 'offline')
    },
    [show],
  )

  /** После отказа адрес уже новый, а экран ещё прежний: приводим оба к тому, что на сервере. */
  const resync = useCallback(async () => {
    const actual = await openOrder().catch(() => null)
    if (actual) showFromServer(actual)
    else window.history.replaceState({ fromServer: true }, '', stateHref(shownState.current))
  }, [showFromServer])

  const enqueue = useCallback(
    (request: () => Promise<ServerOrder>, target?: StateId) => {
      queuedRequests.current += 1
      queue.current = queue.current.then(async () => {
        // Подключиться не вышло, пока действие ждало очереди: показываем его только на экране.
        if (target && !isOnline.current) {
          queuedRequests.current -= 1
          showOffline(target)
          return
        }
        setBusy(true)
        setRefusal('')
        try {
          showFromServer(await request())
        } catch (error) {
          const refused = error instanceof RequestRefused
          if (refused) setRefusal(error.message)

          if (refused && isOnline.current) await resync()
          else showOffline(target ?? getState(urlState()).id)
        } finally {
          queuedRequests.current -= 1
          setBusy(false)
        }
      })
    },
    [showFromServer, showOffline, resync],
  )

  const connect = useCallback(() => {
    enqueue(async () => {
      const opened = await openOrder()
      // Ссылка `?state=` обещает конкретное состояние, поэтому она важнее сохранённого.
      // Но адрес, который мы сами записали вслед за сервером, — не просьба посетителя.
      const wanted = window.history.state?.fromServer
        ? undefined
        : STATES.find((s) => s.id === urlState())?.id
      return wanted && wanted !== opened.state ? sendDemoState(wanted) : opened
    })
  }, [enqueue])

  const changeState = useCallback(
    (id: StateId, request: () => Promise<ServerOrder>) => {
      if (isOnline.current || queuedRequests.current > 0) enqueue(request, id)
      else show(id, staticOrder, hasApi ? 'offline' : 'static')
    },
    [enqueue, show],
  )

  const changeStateAndUrl = (id: StateId, request: () => Promise<ServerOrder>) => {
    if (urlState() !== id) window.history.pushState(null, '', stateHref(id))
    changeState(id, request)
  }
  const setDemoState = (id: StateId) => changeStateAndUrl(id, () => sendDemoState(id))
  const decide = (decision: Decision) =>
    changeStateAndUrl(DECISIONS[decision], () => sendDecision(decision, state.id))

  useEffect(() => {
    if (hasApi) connect()
  }, [connect])

  useEffect(() => {
    const onPopState = () => {
      const { id } = getState(urlState())
      changeState(id, () => sendDemoState(id))
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [changeState])

  return { state, order, connection, busy, refusal, decide, setDemoState, retry: connect }
}
