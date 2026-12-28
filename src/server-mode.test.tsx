// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DECISIONS, type Decision } from './model/decision.ts'
import type { StateId } from './model/journey.ts'
import { order as staticOrder } from './model/order.ts'

/** Сервер в памяти. Настоящий проверяется отдельно, в server/test. */
class FakeServer {
  state: StateId = 'matching'
  known = false
  down = false
  requests: string[] = []

  fetch = async (url: string, init: RequestInit) => {
    const path = `${init.method} ${url.replace('http://api.test/api', '')}`
    this.requests.push(path)
    if (this.down) throw new TypeError('Failed to fetch')

    const body = init.body ? JSON.parse(init.body as string) : {}
    const order = () => ({ ...staticOrder, id: 'order-1', number: '853933-API', state: this.state })

    if (path === 'POST /demo/orders') {
      this.known = true
      return Response.json({ token: 'secret', order: order() }, { status: 201 })
    }
    if (!this.known || new Headers(init.headers).get('authorization') !== 'Bearer secret') {
      return Response.json({ code: 'order_not_found', message: 'Заявка не найдена' }, { status: 404 })
    }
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
  Element.prototype.scrollTo = () => {}
  localStorage.clear()
  window.history.replaceState(null, '', '/')
})

afterEach(() => {
  cleanup()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

/** Новая загрузка страницы: ключ к заявке берётся из хранилища, а не из памяти. */
async function openPage(search = '') {
  if (search) window.history.replaceState(null, '', search)
  const { App } = await import('./App.tsx')
  return render(<App />)
}

const headline = (name: string) => screen.findByRole('heading', { name })
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }))

describe('с сервером', () => {
  it('создаёт копию заявки один раз и показывает данные сервера', async () => {
    const page = await openPage()
    expect(screen.getByText('Загружаем заявку…')).toBeTruthy()
    await headline('Заявка № 853933-API')
    page.unmount()

    vi.resetModules()
    server.state = 'agreed'
    window.history.replaceState(null, '', '/')
    await openPage()
    await headline('Состав согласован, ждём оплату')
    expect(server.requests).toEqual(['POST /demo/orders', 'GET /orders/order-1'])
  })

  it('решение покупателя уходит в API покупателя, переключатель — в демо', async () => {
    await openPage('?state=decision')
    await headline('Нужно ваше решение')
    press('Продолжить с 9 позициями')
    await headline('Состав согласован, ждём оплату')
    fireEvent.click(screen.getByRole('link', { name: 'Отгружена' }))
    await headline('Заказ отгружен')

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
    await headline('Нужно ваше решение')
    server.state = 'paid'
    press('Продолжить с 9 позициями')

    await headline('Оплата получена, готовим отгрузку')
    await screen.findByText('Заявка уже изменилась')
    expect(window.location.search).toBe('?state=paid')
  })

  it('удалённую копию заменяет новой', async () => {
    localStorage.setItem('buyer-cabinet', JSON.stringify({ id: 'old', token: 'old' }))
    await openPage()
    await headline('Подобрали 9 из 10')
    expect(server.requests).toEqual(['GET /orders/old', 'POST /demo/orders'])
  })

  it('быстрые нажатия применяются по порядку', async () => {
    await openPage()
    await headline('Подобрали 9 из 10')
    for (const name of ['Принята', 'Оплачена', 'Отгружена', 'Ждёт оплаты']) {
      fireEvent.click(screen.getByRole('link', { name }))
    }
    await headline('Состав согласован, ждём оплату')
    await waitFor(() => expect(server.requests).toHaveLength(5))
    expect(server.state).toBe('agreed')
    expect(window.location.search).toBe('?state=agreed')
  })
})

describe('без сервера', () => {
  it('недоступен при открытии: кабинет работает на данных из сборки, потом подключается', async () => {
    server.down = true
    await openPage('?state=decision')
    await headline('Нужно ваше решение')
    await screen.findByText(/Сервер недоступен/)
    press('Продолжить с 9 позициями')
    await headline('Состав согласован, ждём оплату')

    server.down = false
    press('Повторить')
    await headline('Заявка № 853933-API')
    await headline('Состав согласован, ждём оплату')
    expect(screen.queryByText(/Сервер недоступен/)).toBeNull()
  })

  it('пропал во время работы: действие видно на экране, об ошибке сказано', async () => {
    await openPage()
    await headline('Подобрали 9 из 10')
    server.down = true
    press('Продолжить с 9 позициями')
    await headline('Состав согласован, ждём оплату')
    await screen.findByText(/Сервер недоступен/)
  })

  it('адрес API не задан: ни одного запроса и никаких сообщений', async () => {
    vi.stubEnv('VITE_API_URL', '')
    await openPage('?state=decision')
    await headline('Нужно ваше решение')
    press('Искать дальше')
    await headline('Подобрали 9 из 10')

    window.history.back()
    await headline('Нужно ваше решение')
    expect(server.requests).toEqual([])
    expect(screen.queryByText(/Сервер|сервер/)).toBeNull()
  })
})
