import { readFile } from 'node:fs/promises'
import type { InjectOptions } from 'fastify'
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest'
import source from '../../src/data/order.json' with { type: 'json' }
import { DECISIONS, type Decision } from '../../src/model/decision.ts'
import { STATES, type StateId } from '../../src/model/journey.ts'
import { buildApp } from '../src/app.ts'
import { createPool, inTransaction } from '../src/db.ts'
import type { CreatedOrder, EventView, OrderView } from '../src/schemas.ts'

const pool = createPool(inject('databaseUrl'))
const app = await buildApp({
  pool,
  demoMode: true,
  corsOrigins: ['https://shop.example'],
  trustProxy: false,
})

beforeAll(() => app.ready())
afterAll(async () => {
  await app.close()
  await pool.end()
})

// Лимиты считаются по адресу, поэтому у каждого посетителя в тестах он свой.
let visitorCount = 0
class Visitor {
  readonly ip = `10.0.0.${++visitorCount}`
  id = ''
  token = ''

  static async open(state?: StateId) {
    const visitor = new Visitor()
    const { token, order } = (await visitor.send('POST', '/api/demo/orders')).json<CreatedOrder>()
    visitor.id = order.id
    visitor.token = token
    if (state) await visitor.demo(state)
    return visitor
  }

  send(method: 'GET' | 'POST' | 'PUT', url: string, payload?: InjectOptions['payload']) {
    return app.inject({
      method,
      url,
      payload,
      remoteAddress: this.ip,
      headers: this.token ? { authorization: `Bearer ${this.token}` } : {},
    })
  }

  url = (path = '') => `/api/orders/${this.id}${path}`
  get = async () => (await this.send('GET', this.url())).json<OrderView>()
  events = async () => (await this.send('GET', this.url('/events'))).json<EventView[]>()
  demo = (state: StateId) => this.send('PUT', `/api/demo/orders/${this.id}/state`, { state })
  decide = (decision: Decision, expectedState: StateId) =>
    this.send('POST', this.url('/decision'), { decision, expectedState })
}

describe('заявка и суммы', () => {
  it('отдаёт 10 позиций ровно с теми данными, что в задании', async () => {
    const order = await (await Visitor.open()).get()

    expect(order.number).toBe('853933')
    expect(order.state).toBe('matching')
    expect(order.items).toHaveLength(10)
    for (const [index, item] of order.items.entries()) {
      // Поля без значения сервер не присылает вовсе.
      const expected = Object.entries(source.items[index]!).filter(([, value]) => value !== null)
      expect(item).toEqual(Object.fromEntries(expected))
    }
  })

  it('сумма девяти позиций равна сумме счёта: 131 786 ₽', async () => {
    const order = await (await Visitor.open()).get()
    const matched = order.items.filter((item) => item.status === 'matched')

    expect(matched).toHaveLength(9)
    expect(matched.reduce((sum, item) => sum + item.lineTotalKopecks, 0)).toBe(13_178_600)
    expect(order.invoice?.totalKopecks).toBe(13_178_600)
  })

  it('у принятой заявки ещё нет ни цен, ни счёта', async () => {
    const visitor = await Visitor.open('received')
    const order = await visitor.get()

    expect(order.items.every((item) => item.status === 'pending')).toBe(true)
    expect(order.invoice).toBeNull()
    expect(JSON.stringify(order)).not.toMatch(/price|total|supplier/i)

    const invoice = await visitor.send('GET', visitor.url('/invoice'))
    expect(invoice.statusCode).toBe(409)
    expect(invoice.json().code).toBe('invoice_not_ready')
  })

  it('отдаёт PDF счёта без изменений', async () => {
    const visitor = await Visitor.open()
    const response = await visitor.send('GET', visitor.url('/invoice'))

    expect(response.statusCode).toBe(200)
    expect(response.headers['content-type']).toBe('application/pdf')
    expect(response.headers['content-disposition']).toContain(
      encodeURIComponent('Счёт DEMO-853933.pdf'),
    )
    expect(response.rawPayload).toEqual(await readFile('../public/invoice-demo.pdf'))
  })
})

describe('доступ', () => {
  it('чужая заявка недоступна ни одним запросом и не меняется', async () => {
    const owner = await Visitor.open('decision')
    const stranger = await Visitor.open()
    stranger.id = owner.id

    const responses = await Promise.all([
      stranger.send('GET', stranger.url()),
      stranger.send('GET', stranger.url('/events')),
      stranger.send('GET', stranger.url('/invoice')),
      stranger.decide('continue', 'decision'),
      stranger.demo('paid'),
    ])
    for (const response of responses) {
      expect(response.statusCode).toBe(404)
      expect(response.json()).toEqual({ code: 'order_not_found', message: 'Заявка не найдена' })
    }
    expect((await owner.get()).state).toBe('decision')
  })

  it('без токена — 401', async () => {
    const visitor = await Visitor.open()
    visitor.token = ''
    const response = await visitor.send('GET', visitor.url())
    expect(response.statusCode).toBe(401)
    expect(response.json().code).toBe('unauthorized')
  })

  it('токен в базе не хранится, только хеш', async () => {
    const visitor = await Visitor.open()
    const { rows } = await pool.query('select row_to_json(o)::text as row from orders o where id = $1', [
      visitor.id,
    ])
    expect(rows[0].row).not.toContain(visitor.token)
  })

  it('просроченная копия недоступна и удаляется вместе со всеми данными', async () => {
    const visitor = await Visitor.open()
    await pool.query('update orders set expires_at = now() where id = $1', [visitor.id])
    expect((await visitor.send('GET', visitor.url())).statusCode).toBe(404)

    await Visitor.open()
    for (const table of ['orders', 'order_items', 'offers', 'invoices', 'order_events']) {
      const column = table === 'orders' ? 'id' : 'order_id'
      const { rowCount } = await pool.query(`select 1 from ${table} where ${column} = $1`, [visitor.id])
      expect(rowCount, table).toBe(0)
    }
  })
})

describe('решение покупателя', () => {
  const decisions = Object.keys(DECISIONS) as Decision[]
  const cases = STATES.flatMap((state) =>
    decisions.map((decision) => ({
      from: state.id,
      decision,
      to: DECISIONS[decision],
      allowed: state.choices.some((choice) => choice.decision === decision),
    })),
  ).filter(({ from, to }) => from !== to)

  it('правила те же, что в README: покупателю доступны ровно три перехода', () => {
    expect(cases.filter((c) => c.allowed).map((c) => `${c.from} → ${c.to}`)).toEqual([
      'matching → agreed',
      'decision → agreed',
      'decision → matching',
    ])
  })

  it.each(cases)('$from, $decision: разрешено — $allowed', async ({ from, decision, to, allowed }) => {
    const visitor = await Visitor.open(from)
    const before = await visitor.events()
    const response = await visitor.decide(decision, from)

    if (allowed) {
      expect(response.statusCode).toBe(200)
      expect(response.json().state).toBe(to)
      expect((await visitor.events()).slice(before.length)).toEqual([
        { at: expect.any(String), actor: 'buyer', from, to },
      ])
    } else {
      expect(response.statusCode).toBe(409)
      expect(response.json().code).toBe('transition_not_allowed')
      expect((await visitor.get()).state).toBe(from)
      expect(await visitor.events()).toEqual(before)
    }
  })

  it('повтор того же решения ничего не меняет и не пишет в журнал', async () => {
    const visitor = await Visitor.open('decision')
    await visitor.decide('continue', 'decision')
    const before = await visitor.events()

    const repeat = await visitor.decide('continue', 'decision')
    expect(repeat.statusCode).toBe(200)
    expect(repeat.json().state).toBe('agreed')
    expect(await visitor.events()).toEqual(before)
  })

  it('не применяет решение, принятое по устаревшему экрану', async () => {
    const visitor = await Visitor.open('matching')
    const response = await visitor.decide('continue', 'decision')
    expect(response.statusCode).toBe(409)
    expect(response.json().code).toBe('order_changed')
    expect((await visitor.get()).state).toBe('matching')
  })

  it('десять одинаковых решений разом — одна запись в журнале', async () => {
    const visitor = await Visitor.open('decision')
    const before = await visitor.events()
    const responses = await Promise.all(
      Array.from({ length: 10 }, () => visitor.decide('continue', 'decision')),
    )
    expect(responses.map((r) => r.statusCode)).toEqual(Array(10).fill(200))
    expect(await visitor.events()).toHaveLength(before.length + 1)
  })

  it('из двух разных решений разом проходит ровно одно', async () => {
    for (let round = 0; round < 10; round++) {
      const visitor = await Visitor.open('decision')
      const responses = await Promise.all([
        visitor.decide('continue', 'decision'),
        visitor.decide('keep_searching', 'decision'),
      ])
      expect(responses.map((r) => r.statusCode).sort()).toEqual([200, 409])

      const winner = responses.find((r) => r.statusCode === 200)!.json<OrderView>()
      expect((await visitor.get()).state).toBe(winner.state)
      expect((await visitor.events()).filter((e) => e.actor === 'buyer')).toHaveLength(1)
    }
  })
})

describe('демо-переключатель', () => {
  it('ставит любое состояние, в журнале виден отдельно от покупателя', async () => {
    const visitor = await Visitor.open()
    for (const state of ['shipped', 'shipped', 'received'] as const) await visitor.demo(state)

    expect(await visitor.events()).toMatchObject([
      { actor: 'system', from: null, to: 'matching' },
      { actor: 'demo', from: 'matching', to: 'shipped' },
      { actor: 'demo', from: 'shipped', to: 'received' },
    ])
  })

  it('без DEMO_MODE демо-маршрутов нет', async () => {
    const real = await buildApp({ pool, demoMode: false, corsOrigins: [], trustProxy: false })
    const response = await real.inject({ method: 'POST', url: '/api/demo/orders' })
    expect(response.statusCode).toBe(404)
    expect(response.json().code).toBe('route_not_found')
    await real.close()
  })
})

describe('запросы и защита', () => {
  it.each([
    ['неизвестное решение', { decision: 'pay', expectedState: 'decision' }],
    ['неизвестное состояние', { decision: 'continue', expectedState: 'lost' }],
    ['нет поля', { decision: 'continue' }],
    ['лишнее поле', { decision: 'continue', expectedState: 'decision', total: 1 }],
    ['не тот тип', { decision: ['continue'], expectedState: 'decision' }],
  ])('отклоняет тело: %s', async (_name, body) => {
    const visitor = await Visitor.open('decision')
    const response = await visitor.send('POST', visitor.url('/decision'), body)
    expect(response.statusCode).toBe(400)
    expect(response.json()).toEqual({ code: 'validation_error', message: expect.any(String) })
    expect((await visitor.get()).state).toBe('decision')
  })

  it('битый JSON и неверный id — тоже ошибки в общем формате', async () => {
    const visitor = await Visitor.open()
    const broken = await app.inject({
      method: 'POST',
      url: visitor.url('/decision'),
      remoteAddress: visitor.ip,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${visitor.token}` },
      payload: '{',
    })
    expect(broken.statusCode).toBe(400)
    expect(broken.json()).toEqual({ code: 'bad_request', message: 'Не удалось разобрать запрос' })
    expect((await visitor.send('GET', '/api/orders/853933')).json().code).toBe('validation_error')
    expect((await visitor.send('GET', '/api/orders/%zz')).json().code).toBe('bad_request')
  })

  it('ограничивает создание копий с одного адреса', async () => {
    const visitor = new Visitor()
    const statuses: number[] = []
    for (let i = 0; i < 11; i++) {
      statuses.push((await visitor.send('POST', '/api/demo/orders')).statusCode)
    }
    expect(statuses).toEqual([...Array(10).fill(201), 429])
    expect((await visitor.send('POST', '/api/demo/orders')).json().code).toBe('rate_limited')
  })

  it('чужому сайту доступ из браузера не разрешён', async () => {
    const ask = (origin: string) =>
      app.inject({ url: '/api/orders/x', headers: { origin }, remoteAddress: '10.9.9.9' })
    expect((await ask('https://shop.example')).headers['access-control-allow-origin']).toBe(
      'https://shop.example',
    )
    expect((await ask('https://evil.example')).headers['access-control-allow-origin']).toBeUndefined()
  })

  it('заголовки безопасности и запрет кеширования на месте', async () => {
    const visitor = await Visitor.open()
    const { headers } = await visitor.send('GET', visitor.url())
    expect(headers['content-security-policy']).toContain("default-src 'self'")
    expect(headers['x-content-type-options']).toBe('nosniff')
    expect(headers['cache-control']).toBe('no-store')
  })
})

describe('служебное', () => {
  it('health отвечает 200, а без базы 503', async () => {
    expect((await app.inject('/api/health')).statusCode).toBe(200)

    const deadPool = createPool('postgres://nobody@127.0.0.1:1/none')
    const broken = await buildApp({ pool: deadPool, demoMode: false, corsOrigins: [], trustProxy: false })
    const response = await broken.inject('/api/health')
    expect(response.statusCode).toBe(503)
    expect(response.json().code).toBe('database_unavailable')
    await broken.close()
    await deadPool.end()
  })

  it('обрыв соединения посреди транзакции не роняет сервер', async () => {
    const interrupted = inTransaction(pool, async (client) => {
      const { rows } = await client.query<{ pid: number }>('select pg_backend_pid() as pid')
      await pool.query('select pg_terminate_backend($1)', [rows[0]!.pid])
      await client.query('select pg_sleep(1)')
    })
    await expect(interrupted).rejects.toThrow()
    expect((await app.inject('/api/health')).statusCode).toBe(200)
  })

  it('openapi.json в репозитории совпадает с кодом (обновить: npm test -- -u)', async () => {
    await expect(`${JSON.stringify(app.swagger(), null, 2)}\n`).toMatchFileSnapshot('../openapi.json')
  })
})
