import cors from '@fastify/cors'
import helmet from '@fastify/helmet'
import rateLimit from '@fastify/rate-limit'
import fastifyStatic from '@fastify/static'
import swagger from '@fastify/swagger'
import swaggerUi from '@fastify/swagger-ui'
import Fastify, {
  type FastifyError,
  type FastifyReply,
  type FastifyRequest,
  type FastifyServerOptions,
} from 'fastify'
import type { Pool } from 'pg'
import { ApiError } from './errors.ts'
import { buyerRoutes, demoRoutes } from './routes.ts'

export interface AppOptions {
  pool: Pool
  demoMode: boolean
  corsOrigins: string[]
  trustProxy: string | boolean
  /** Папка со сборкой интерфейса. Не задана — сервер отдаёт только API. */
  webDir?: string
  logger?: FastifyServerOptions['logger']
}

function sendError(error: FastifyError, request: FastifyRequest, reply: FastifyReply) {
  if (error instanceof ApiError) {
    return reply.code(error.statusCode).send({ code: error.code, message: error.message })
  }
  if (error.validation) {
    return reply.code(400).send({ code: 'validation_error', message: error.message })
  }
  if (error.statusCode && error.statusCode < 500) {
    return reply
      .code(error.statusCode)
      .send({ code: 'bad_request', message: 'Не удалось разобрать запрос' })
  }
  request.log.error(error)
  return reply.code(500).send({ code: 'internal_error', message: 'Ошибка на сервере' })
}

export async function buildApp(options: AppOptions) {
  const { pool } = options
  const app = Fastify({
    logger: options.logger ?? false,
    trustProxy: options.trustProxy,
    // Ошибки до выбора маршрута, например неверный адрес, в setErrorHandler не попадают.
    frameworkErrors: sendError,
    // По умолчанию Fastify молча приводит типы и выбрасывает лишние поля. Лучше честный отказ.
    ajv: { customOptions: { coerceTypes: false, removeAdditional: false } },
  })

  app.setErrorHandler(sendError)
  app.setNotFoundHandler((_request, reply) =>
    reply.code(404).send({ code: 'route_not_found', message: 'Такого адреса нет' }),
  )

  await app.register(helmet, {
    // HTTPS обеспечивает хостинг. Без этой правки страница ломалась бы при открытии по http.
    contentSecurityPolicy: { directives: { upgradeInsecureRequests: null } },
  })

  await app.register(swagger, {
    openapi: {
      openapi: '3.1.0',
      info: {
        title: 'Кабинет покупателя',
        version: '1.0.0',
        description:
          'Сначала создайте свою копию заявки: `POST /api/demo/orders`. Ответ содержит `id` и `token`, ' +
          'остальные запросы принимают токен в заголовке `Authorization: Bearer …`.',
      },
      components: { securitySchemes: { token: { type: 'http', scheme: 'bearer' } } },
    },
  })
  await app.register(swaggerUi, { routePrefix: '/api/docs' })

  app.get(
    '/api/health',
    { schema: { tags: ['Служебное'], summary: 'Сервер работает и видит базу' } },
    async (request, reply) => {
      try {
        await pool.query('select 1')
        return { status: 'ok' }
      } catch (error) {
        request.log.error(error)
        return reply.code(503).send({ code: 'database_unavailable', message: 'База недоступна' })
      }
    },
  )

  await app.register(
    async (api) => {
      await api.register(cors, {
        origin: options.corsOrigins,
        methods: ['GET', 'POST', 'PUT'],
        maxAge: 86_400,
      })
      await api.register(rateLimit, {
        max: 120,
        timeWindow: '1 minute',
        errorResponseBuilder: () =>
          new ApiError(429, 'rate_limited', 'Слишком много запросов, подождите минуту.'),
      })
      api.addHook('onSend', async (_request, reply) => {
        reply.header('cache-control', 'no-store')
      })
      await api.register(buyerRoutes, { pool })
      if (options.demoMode) await api.register(demoRoutes, { pool, prefix: '/demo' })
    },
    { prefix: '/api' },
  )

  if (options.webDir) await app.register(fastifyStatic, { root: options.webDir })

  return app
}
