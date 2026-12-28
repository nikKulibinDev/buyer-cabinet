import { createHash, randomBytes } from 'node:crypto'
import type { Pool, PoolClient } from 'pg'
import source from '../../src/data/order.json' with { type: 'json' }
import { DECISIONS, type Decision } from '../../src/model/decision.ts'
import { DEFAULT_STATE, getState, hasOffer, type StateId } from '../../src/model/journey.ts'
import { inTransaction, type Db } from './db.ts'
import { ApiError } from './errors.ts'
import type { CreatedOrder, EventView, OrderView } from './schemas.ts'

/** Сколько живёт копия заявки одного посетителя демо. */
const LIFETIME = '7 days'

/** Чем посетитель подтверждает право на заявку: её id из адреса и токен из заголовка. */
export interface Access {
  orderId: string
  token: string
}

interface OrderRow {
  id: string
  number: string
  state: StateId
  payer_name: string
  payer_inn: string
  payer_kpp: string
  payer_address: string
  payer_email: string
  expires_at: Date
}

interface ItemRow {
  position: number
  client_name: string
  quantity: number
  unit: string
  supplier_name: string | null
  supplier_sku: string
  unit_price_kopecks: number
  line_total_kopecks: number
  shipping_eta: string | null
}

interface InvoiceRow {
  number: string
  filename: string
  total_kopecks: number
}

const hash = (token: string) => createHash('sha256').update(token).digest()

/**
 * Единственный вход к заявке. Чужая, просроченная и несуществующая отвечают одинаково,
 * чтобы по ответу нельзя было узнать, что заявка с таким id есть.
 */
async function findOrder(db: Db, access: Access, lock: '' | 'for update' = ''): Promise<OrderRow> {
  const { rows } = await db.query<OrderRow>(
    `select id, number, state, payer_name, payer_inn, payer_kpp, payer_address, payer_email, expires_at
       from orders
      where id = $1 and access_token_hash = $2 and expires_at > now()
      ${lock}`,
    [access.orderId, hash(access.token)],
  )
  if (!rows[0]) throw new ApiError(404, 'order_not_found', 'Заявка не найдена')
  return rows[0]
}

async function findInvoice(db: Db, order: OrderRow): Promise<InvoiceRow | null> {
  if (!hasOffer(getState(order.state))) return null
  const { rows } = await db.query<InvoiceRow>(
    'select number, filename, total_kopecks from invoices where order_id = $1',
    [order.id],
  )
  return rows[0] ?? null
}

/** Пока заявка только принята, предложений и счёта для покупателя ещё нет, и API их не отдаёт. */
async function toView(db: Db, order: OrderRow): Promise<OrderView> {
  const offered = hasOffer(getState(order.state))
  const { rows } = await db.query<ItemRow>(
    `select i.position, i.client_name, i.quantity, i.unit,
            o.supplier_name, o.supplier_sku, o.unit_price_kopecks, o.shipping_eta,
            o.unit_price_kopecks * i.quantity as line_total_kopecks
       from order_items i
       left join offers o using (order_id, position)
      where i.order_id = $1
      order by i.position`,
    [order.id],
  )
  const invoice = await findInvoice(db, order)

  return {
    id: order.id,
    number: order.number,
    state: order.state,
    payer: {
      name: order.payer_name,
      inn: order.payer_inn,
      kpp: order.payer_kpp,
      address: order.payer_address,
      email: order.payer_email,
    },
    items: rows.map((row) => {
      const base = {
        id: row.position,
        clientName: row.client_name,
        quantity: row.quantity,
        unit: row.unit,
      }
      if (!offered || row.supplier_name === null) return { status: 'pending', ...base }
      return {
        status: 'matched',
        ...base,
        supplierName: row.supplier_name,
        supplierSku: row.supplier_sku,
        unitPriceKopecks: row.unit_price_kopecks,
        lineTotalKopecks: row.line_total_kopecks,
        shippingEta: row.shipping_eta,
      }
    }),
    invoice: invoice && {
      number: invoice.number,
      filename: invoice.filename,
      totalKopecks: invoice.total_kopecks,
    },
    expiresAt: order.expires_at.toISOString(),
  }
}

export async function getOrder(pool: Pool, access: Access): Promise<OrderView> {
  return toView(pool, await findOrder(pool, access))
}

export async function getInvoice(pool: Pool, access: Access): Promise<InvoiceRow> {
  const invoice = await findInvoice(pool, await findOrder(pool, access))
  if (!invoice) throw new ApiError(409, 'invoice_not_ready', 'Счёта по этой заявке пока нет')
  return invoice
}

export async function getEvents(pool: Pool, access: Access): Promise<EventView[]> {
  const order = await findOrder(pool, access)
  const { rows } = await pool.query<{
    actor: EventView['actor']
    from_state: StateId | null
    to_state: StateId
    created_at: Date
  }>(
    `select actor, from_state, to_state, created_at
       from order_events where order_id = $1 order by id`,
    [order.id],
  )
  return rows.map((row) => ({
    at: row.created_at.toISOString(),
    actor: row.actor,
    from: row.from_state,
    to: row.to_state,
  }))
}

/** Меняет состояние и пишет журнал. Вызывать внутри транзакции, где строка заявки заблокирована. */
async function moveTo(client: PoolClient, order: OrderRow, to: StateId, actor: 'buyer' | 'demo') {
  await client.query('update orders set state = $2 where id = $1', [order.id, to])
  await client.query(
    'insert into order_events (order_id, actor, from_state, to_state) values ($1, $2, $3, $4)',
    [order.id, actor, order.state, to],
  )
  return { ...order, state: to }
}

/**
 * Решение покупателя. `for update` ставит одновременные решения в очередь: второе увидит
 * состояние уже после первого и получит отказ, а не перезапишет его.
 */
export async function decide(
  pool: Pool,
  access: Access,
  decision: Decision,
  expectedState: StateId,
): Promise<OrderView> {
  const to = DECISIONS[decision]
  return inTransaction(pool, async (client) => {
    const order = await findOrder(client, access, 'for update')

    // Повтор того же решения: заявка уже там, менять нечего.
    if (order.state === to) return toView(client, order)

    if (order.state !== expectedState) {
      throw new ApiError(409, 'order_changed', 'Заявка уже изменилась. Проверьте её и решите заново')
    }
    if (!getState(order.state).choices.some((choice) => choice.to === to)) {
      throw new ApiError(409, 'transition_not_allowed', 'Сейчас это решение принять нельзя')
    }
    return toView(client, await moveTo(client, order, to, 'buyer'))
  })
}

/** Демо-переключатель: ставит любое состояние, минуя правила. В журнале отмечен отдельно. */
export async function setDemoState(pool: Pool, access: Access, to: StateId): Promise<OrderView> {
  return inTransaction(pool, async (client) => {
    const order = await findOrder(client, access, 'for update')
    if (order.state === to) return toView(client, order)
    return toView(client, await moveTo(client, order, to, 'demo'))
  })
}

/** Создаёт посетителю демо его собственную копию учебной заявки. */
export async function createDemoOrder(pool: Pool): Promise<CreatedOrder> {
  // 256 случайных бит не подобрать. В базе лежит только хеш: её утечка не даст доступа к заявкам.
  const token = randomBytes(32).toString('base64url')
  const { payer, invoice, items } = source

  const order = await inTransaction(pool, async (client) => {
    // Копии появляются только здесь, поэтому здесь же удаляем просроченные: отдельный планировщик не нужен.
    await client.query('delete from orders where expires_at <= now()')

    const { rows } = await client.query<OrderRow>(
      `insert into orders (access_token_hash, number, state, payer_name, payer_inn, payer_kpp,
                           payer_address, payer_email, expires_at)
       values ($1, $2, $3, $4, $5, $6, $7, $8, now() + $9::interval)
       returning *`,
      [
        hash(token),
        source.number,
        DEFAULT_STATE,
        payer.name,
        payer.inn,
        payer.kpp,
        payer.address,
        payer.email,
        LIFETIME,
      ],
    )
    const created = rows[0]!

    await client.query(
      `insert into order_items (order_id, position, client_name, quantity, unit)
       select $1, id, "clientName", quantity, unit
         from jsonb_to_recordset($2) as item (id int, "clientName" text, quantity int, unit text)`,
      [created.id, JSON.stringify(items)],
    )
    await client.query(
      `insert into offers (order_id, position, supplier_name, supplier_sku, unit_price_kopecks, shipping_eta)
       select $1, id, "supplierName", "supplierSku", "unitPriceKopecks", "shippingEta"
         from jsonb_to_recordset($2)
           as item (id int, "supplierName" text, "supplierSku" text, "unitPriceKopecks" bigint, "shippingEta" text)`,
      [created.id, JSON.stringify(items.filter((item) => item.status === 'matched'))],
    )
    await client.query(
      'insert into invoices (order_id, number, filename, total_kopecks) values ($1, $2, $3, $4)',
      [created.id, invoice.number, invoice.filename, source.totalKopecks],
    )
    await client.query(
      `insert into order_events (order_id, actor, to_state) values ($1, 'system', $2)`,
      [created.id, created.state],
    )
    return toView(client, created)
  })

  return { token, order }
}
