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
import { getState, STATES, type JourneyState, type StateId } from './model/journey.ts'
import { order as staticOrder, type Order } from './model/order.ts'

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
  /** Идёт запрос к серверу. */
  busy: boolean
  /** Почему сервер отклонил последнее действие. */
  refusal: string
  /** Решение покупателя. */
  choose: (id: StateId) => void
  /** Демо-переключатель. */
  select: (id: StateId) => void
  retry: () => void
}

/** Состояние заявки повторяется в адресе: им можно поделиться, и работает кнопка «Назад». */
export function useJourney(): Journey {
  const [state, setState] = useState(() => getState(urlState()))
  const [order, setOrder] = useState(staticOrder)
  const [connection, setConnection] = useState<Connection>(hasApi() ? 'loading' : 'static')
  const [busy, setBusy] = useState(false)
  const [refusal, setRefusal] = useState('')

  // Запросы идут строго по очереди: ответы на быстрые нажатия не обгонят друг друга.
  const queue = useRef<Promise<void>>(Promise.resolve())
  const online = useRef(false)
  const pending = useRef(0)
  const shown = useRef(state.id)

  const show = useCallback((id: StateId, nextOrder: Order, nextConnection: Connection) => {
    online.current = nextConnection === 'online'
    shown.current = id
    const update = () => {
      setState(getState(id))
      setOrder(nextOrder)
      setConnection(nextConnection)
    }
    if (document.startViewTransition) {
      // Браузер вправе пропустить анимацию, например в скрытой вкладке. Экран обновится всё равно.
      document.startViewTransition(() => flushSync(update)).ready.catch(() => {})
    } else {
      update()
    }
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

  const run = useCallback(
    (request: () => Promise<ServerOrder>, target?: StateId) => {
      pending.current += 1
      queue.current = queue.current.then(async () => {
        // Подключиться не вышло, пока действие ждало очереди: показываем его только на экране.
        if (target && !online.current) {
          pending.current -= 1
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

          if (!refused || !online.current) {
            // Сервер не ответил: кабинет остаётся рабочим на данных из сборки.
            showOffline(target ?? getState(urlState()).id)
          } else {
            // Экран разошёлся с сервером: показываем то, что есть на самом деле.
            const actual = await openOrder().catch(() => null)
            if (actual) showFromServer(actual)
            // Адрес уже сменился вслед за нажатием, а экран остался прежним: возвращаем и адрес.
            else window.history.replaceState({ fromServer: true }, '', stateHref(shown.current))
          }
        } finally {
          pending.current -= 1
          setBusy(false)
        }
      })
    },
    [showOffline, showFromServer],
  )

  const connect = useCallback(() => {
    run(async () => {
      const opened = await openOrder()
      // Ссылка `?state=` обещает конкретное состояние, поэтому она важнее сохранённого.
      const wanted = window.history.state?.fromServer
        ? undefined
        : STATES.find((s) => s.id === urlState())?.id
      return wanted && wanted !== opened.state ? sendDemoState(wanted) : opened
    })
  }, [run])

  /** Переводит заявку в состояние: через сервер, а без него — только на экране. */
  const apply = useCallback(
    (id: StateId, request: () => Promise<ServerOrder>) => {
      if (online.current || pending.current > 0) run(request, id)
      else show(id, staticOrder, hasApi() ? 'offline' : 'static')
    },
    [run, show],
  )

  const go = (id: StateId, request: () => Promise<ServerOrder>) => {
    if (urlState() !== id) window.history.pushState(null, '', stateHref(id))
    apply(id, request)
  }
  const select = (id: StateId) => go(id, () => sendDemoState(id))
  const choose = (id: StateId) => go(id, () => sendDecision(id, state.id))

  useEffect(() => {
    if (hasApi()) connect()
  }, [connect])

  useEffect(() => {
    const onPopState = () => {
      const { id } = getState(urlState())
      apply(id, () => sendDemoState(id))
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [apply])

  return { state, order, connection, busy, refusal, choose, select, retry: connect }
}
