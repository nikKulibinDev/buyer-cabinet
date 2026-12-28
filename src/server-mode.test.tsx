// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DECISIONS, type Decision } from './model/decision.ts'
import { getState, type StateId } from './model/journey.ts'
import { staticOrder } from './model/order.ts'

/** Сервер в памяти. Настоящий проверяется отдельно, в server/test. */
class FakeServer {
  state: StateId = 'matching'
  known = false
  down = false
  limited = false
  requests: string[] = []
  /** Задержка ответа: пока она не закончилась, запрос «в пути». */
  beforeAnswer = async () => {}

  fetch = async (url: string, init: RequestInit) => {
    const path = `${init.method} ${url.replace('http://api.test/api', '')}`
    this.requests.push(path)
    await this.beforeAnswer()
    if (this.down) throw new TypeError('Failed to fetch')
    if (this.limited) {
      return Response.json({ code: 'rate_limited', message: 'Слишком много запросов' }, { status: 429 })
    }

    const body = init.body ? JSON.parse(init.body as string) : {}
    const order = () => ({ ...staticOrder, id: 'order-1', number: '853933-API', state: this.state })

    if (path === 'POST /demo/orders') {
      this.known = true
      return Response.json({ token: 'secret', order: order() }, { status: 201 })
    }
    if (!this.known || new Headers(init.headers).get('authorization') !== 'Bearer secret') {
      return Response.json({ code: 'order_not_found', message: 'Заявка не найдена' }, { status: 404 })
    }
    if (path.endsWith('/invoice')) return new Response('%PDF')
    if (path.startsWith('PUT')) this.state = body.state
    if (path.endsWith('/decision')) {
      if (this.state !== body.expectedState) {
        return Response.json({ code: 'order_changed', message: 'Заявка уже изменилась' }, { status: 409 })
      }
      this.state = DECISIONS[body.decision as Decision]
    }
    return Response.json(order())
  }
}

let server: FakeServer

beforeEach(() => {
  server = new FakeServer()
  vi.resetModules()
  vi.stubEnv('VITE_API_URL', 'http://api.test/api/')
  vi.stubGlobal('fetch', vi.fn(server.fetch))
  localStorage.clear()
  window.history.replaceState(null, '', '/')
})

afterEach(() => {
  cleanup()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

/** Новая загрузка страницы: ключ к заявке берётся из хранилища, а не из памяти. */
async function openPage(search = '') {
  if (search) window.history.replaceState(null, '', search)
  const { App } = await import('./App.tsx')
  return render(<App />)
}

/** Состояние узнаём по переключателю, а не по текстам карточек: тексты могут меняться. */
const screenShows = (id: StateId) =>
  waitFor(() => {
    const links = screen.getAllByRole('link', { hidden: true })
    const selected = links.find((link) => link.hasAttribute('aria-current'))
    expect(selected?.textContent).toBe(getState(id).demoLabel)
  })
const serverData = () => screen.findByText(/853933-API/)
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
const switchTo = (name: string) =>
  fireEvent.click(screen.getByRole('link', { name, hidden: true }))

describe('с сервером', () => {
  it('создаёт копию заявки один раз и показывает данные сервера', async () => {
    const page = await openPage()
    expect(screen.getByText('Загружаем заявку…')).toBeTruthy()
    await serverData()
    page.unmount()

    vi.resetModules()
    server.state = 'agreed'
    window.history.replaceState(null, '', '/')
    await openPage()
    await screenShows('agreed')
    expect(server.requests).toEqual(['POST /demo/orders', 'GET /orders/order-1'])
  })

  it('решение покупателя уходит в API покупателя, переключатель — в демо', async () => {
    await openPage('?state=decision')
    await screenShows('decision')
    press('Продолжить с 9 позициями')
    await screenShows('agreed')
    switchTo('Отгружена')
    await screenShows('shipped')

    expect(server.requests).toEqual([
      'POST /demo/orders',
      'PUT /demo/orders/order-1/state',
      'POST /orders/order-1/decision',
      'PUT /demo/orders/order-1/state',
    ])
    expect(window.location.search).toBe('?state=shipped')
  })

  it('если заявка уже изменилась, объясняет это и показывает настоящее состояние', async () => {
    await openPage('?state=decision')
    await screenShows('decision')
    server.state = 'paid'
    press('Продолжить с 9 позициями')

    await screenShows('paid')
    await screen.findByText('Заявка уже изменилась')
    expect(window.location.search).toBe('?state=paid')
  })

  it('удалённую копию заменяет новой', async () => {
    localStorage.setItem('buyer-cabinet', JSON.stringify({ id: 'old', token: 'old' }))
    await openPage()
    await screenShows('matching')
    expect(server.requests).toEqual(['GET /orders/old', 'POST /demo/orders'])
  })

  it('счёт скачивает через API, а не из сборки', async () => {
    await openPage()
    await screenShows('matching')
    const createUrl = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:invoice')
    const saved = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})

    fireEvent.click(screen.getByRole('link', { name: /Скачать счёт/ }))
    await waitFor(() => expect(saved).toHaveBeenCalledOnce())
    expect(server.requests.at(-1)).toBe('GET /orders/order-1/invoice')
    expect(createUrl).toHaveBeenCalledOnce()
    expect(saved.mock.contexts[0]).toMatchObject({ download: 'Счёт DEMO-853933.pdf' })
  })

  it('при отказе из-за лимита экран и адрес остаются прежними', async () => {
    await openPage()
    await screenShows('matching')
    server.limited = true
    switchTo('Оплачена')
    await screen.findByText('Слишком много запросов')
    await screenShows('matching')
    expect(window.location.search).toBe('?state=matching')
  })

  it('быстрые нажатия применяются по порядку', async () => {
    await openPage()
    await screenShows('matching')
    for (const name of ['Принята', 'Оплачена', 'Отгружена', 'Ждёт оплаты']) {
      switchTo(name)
    }
    await screenShows('agreed')
    await waitFor(() => expect(server.requests).toHaveLength(5))
    expect(server.state).toBe('agreed')
    expect(window.location.search).toBe('?state=agreed')
  })

  it('перезагрузка старой вкладки не отменяет решение, принятое в другой', async () => {
    const oldTab = await openPage()
    await screenShows('matching')
    server.state = 'agreed'

    oldTab.unmount()
    vi.resetModules()
    await openPage()
    await screenShows('agreed')
    expect(server.state).toBe('agreed')
  })

  it('«Назад» возвращает и экран, и заявку на сервере', async () => {
    await openPage('?state=decision')
    await screenShows('decision')
    press('Искать дальше')
    await screenShows('matching')

    window.history.back()
    await screenShows('decision')
    await waitFor(() => expect(server.state).toBe('decision'))
  })
})

describe('без сервера', () => {
  it('недоступен при открытии: кабинет работает на данных из сборки, потом подключается', async () => {
    server.down = true
    await openPage('?state=decision')
    await screenShows('decision')
    await screen.findByText(/Сервер недоступен/)
    press('Продолжить с 9 позициями')
    await screenShows('agreed')

    server.down = false
    press('Повторить')
    await serverData()
    await screenShows('agreed')
    expect(screen.queryByText(/Сервер недоступен/)).toBeNull()
  })

  it('решение, принятое во время переподключения, доходит до сервера', async () => {
    server.down = true
    await openPage('?state=decision')
    await screen.findByText(/Сервер недоступен/)

    server.down = false
    let answer = () => {}
    const delay = new Promise<void>((resolve) => (answer = resolve))
    server.beforeAnswer = async () => {
      if (server.requests.at(-1)?.startsWith('PUT')) await delay
    }
    press('Повторить')
    await waitFor(() => expect(server.requests.at(-1)).toMatch('PUT'))
    press('Продолжить с 9 позициями')
    answer()

    await waitFor(() => expect(server.requests.at(-1)).toMatch('decision'))
    await screenShows('agreed')
    expect(server.state).toBe('agreed')
  })

  it('пропал между двумя быстрыми нажатиями: на экране последнее', async () => {
    await openPage()
    await screenShows('matching')
    server.beforeAnswer = async () => {
      server.down = server.state === 'received'
    }
    switchTo('Принята')
    switchTo('Отгружена')
    await screen.findByText(/Сервер недоступен/)
    await screenShows('shipped')
    expect(window.location.search).toBe('?state=shipped')
  })

  it('пропал во время работы: действие видно на экране, об ошибке сказано', async () => {
    await openPage()
    await screenShows('matching')
    server.down = true
    press('Продолжить с 9 позициями')
    await screenShows('agreed')
    await screen.findByText(/Сервер недоступен/)
  })

  it('пропал перед скачиванием: счёт скачивается из сборки', async () => {
    await openPage()
    await screenShows('matching')
    const createUrl = vi.spyOn(URL, 'createObjectURL')
    const saved = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    server.down = true

    fireEvent.click(screen.getByRole('link', { name: /Скачать счёт/ }))
    await waitFor(() => expect(saved).toHaveBeenCalledOnce())
    expect(server.requests.at(-1)).toBe('GET /orders/order-1/invoice')
    expect(createUrl).not.toHaveBeenCalled()
    expect(saved.mock.contexts[0]).toMatchObject({
      href: expect.stringMatching(/\/invoice-demo\.pdf$/),
      download: 'Счёт DEMO-853933.pdf',
    })
  })

  it('адрес API не задан: ни одного запроса и никаких сообщений', async () => {
    vi.stubEnv('VITE_API_URL', '')
    await openPage('?state=decision')
    await screenShows('decision')
    press('Искать дальше')
    await screenShows('matching')

    window.history.back()
    await screenShows('decision')
    expect(server.requests).toEqual([])
    expect(screen.queryByText(/Сервер|сервер/)).toBeNull()
  })
})
