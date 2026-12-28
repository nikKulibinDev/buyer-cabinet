import { readFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import type { FastifyPluginAsyncTypebox } from '@fastify/type-provider-typebox'
import type { FastifyRequest } from 'fastify'
import type { Pool } from 'pg'
import { Type } from 'typebox'
import { ApiError } from './errors.ts'
import {
  createDemoOrder,
  decide,
  getEvents,
  getInvoice,
  getOrder,
  setDemoState,
  type Access,
} from './orders.ts'
import {
  CreatedOrder,
  DecisionBody,
  errors,
  EventView,
  OrderParams,
  OrderView,
  StateBody,
} from './schemas.ts'

const INVOICES_DIR = join(import.meta.dirname, '../../public')

/** Личность — это id заявки и токен к ней. В настоящем кабинете здесь была бы сессия покупателя. */
function readAccess(request: FastifyRequest<{ Params: { id: string } }>): Access {
  const token = /^Bearer (\S+)$/i.exec(request.headers.authorization ?? '')?.[1]
  if (!token) throw new ApiError(401, 'unauthorized', 'Нужен ключ доступа к заявке')
  return { orderId: request.params.id, token }
}

const secured = { security: [{ token: [] }], params: OrderParams }

/** API покупателя: только то, что покупателю действительно можно. */
export const buyerRoutes: FastifyPluginAsyncTypebox<{ pool: Pool }> = async (app, { pool }) => {
  const tags = ['Покупатель']

  app.get(
    '/orders/:id',
    {
      schema: {
        ...secured,
        tags,
        summary: 'Заявка целиком',
        response: { 200: OrderView, ...errors(400, 401, 404, 429) },
      },
    },
    (request) => getOrder(pool, readAccess(request)),
  )

  app.post(
    '/orders/:id/decision',
    {
      schema: {
        ...secured,
        tags,
        summary: 'Решение покупателя по составу',
        description:
          'Допустимость перехода проверяет сервер. Повтор того же решения возвращает 200 и ничего не меняет.',
        body: DecisionBody,
        response: { 200: OrderView, ...errors(400, 401, 404, 409, 429) },
      },
    },
    (request) =>
      decide(pool, readAccess(request), request.body.decision, request.body.expectedState),
  )

  app.get(
    '/orders/:id/invoice',
    {
      schema: {
        ...secured,
        tags,
        summary: 'Счёт в PDF',
        produces: ['application/pdf'],
        response: {
          200: Type.Unsafe<Buffer>({ type: 'string', format: 'binary' }),
          ...errors(400, 401, 404, 409, 429),
        },
      },
    },
    async (request, reply) => {
      const invoice = await getInvoice(pool, readAccess(request))
      const file = await readFile(join(INVOICES_DIR, basename(invoice.filename)))
      const name = encodeURIComponent(`Счёт ${invoice.number}.pdf`)
      return reply
        .type('application/pdf')
        .header('content-disposition', `attachment; filename="invoice.pdf"; filename*=UTF-8''${name}`)
        .send(file)
    },
  )

  app.get(
    '/orders/:id/events',
    {
      schema: {
        ...secured,
        tags,
        summary: 'История состояний',
        response: { 200: Type.Array(EventView), ...errors(400, 401, 404, 429) },
      },
    },
    (request) => getEvents(pool, readAccess(request)),
  )
}

/** Инструменты проверяющего. Подключаются только при DEMO_MODE=true. */
export const demoRoutes: FastifyPluginAsyncTypebox<{ pool: Pool }> = async (app, { pool }) => {
  const tags = ['Демо']

  app.post(
    '/orders',
    {
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
      schema: {
        tags,
        summary: 'Создать свою копию учебной заявки',
        response: { 201: CreatedOrder, ...errors(429) },
      },
    },
    async (_request, reply) => reply.code(201).send(await createDemoOrder(pool)),
  )

  app.put(
    '/orders/:id/state',
    {
      schema: {
        ...secured,
        tags,
        summary: 'Поставить любое состояние',
        description: 'Заменяет действия поставщика и бухгалтерии, правила переходов не проверяет.',
        body: StateBody,
        response: { 200: OrderView, ...errors(400, 401, 404, 429) },
      },
    },
    (request) => setDemoState(pool, readAccess(request), request.body.state),
  )
}
