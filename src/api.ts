import { DECISIONS, type Decision } from './model/decision.ts'
import type { StateId } from './model/journey.ts'
import type { Order } from './model/order.ts'

/** Адрес задаётся при сборке. Пусто — интерфейс работает на статических данных. */
const apiUrl = (): string => (import.meta.env.VITE_API_URL ?? '').replace(/\/+$/, '')

export const hasApi = () => apiUrl() !== ''

/** Дольше ждать незачем: без ответа кабинет откроется на статических данных. */
const TIMEOUT_MS = 4_000
const STORAGE_KEY = 'buyer-cabinet'

/** Сервер понял запрос и отказал. Сбой сети и ошибки 5xx сюда не попадают. */
export class RequestRefused extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export interface ServerOrder {
  state: StateId
  order: Order
}

interface OrderResponse extends Omit<Order, 'invoice'> {
  id: string
  state: StateId
  invoice: Order['invoice'] | null
}

interface Access {
  id: string
  token: string
}

let access: Access | null = null

async function send(method: string, path: string, body?: unknown): Promise<Response> {
  const response = await fetch(apiUrl() + path, {
    method,
    headers: {
      ...(access && { authorization: `Bearer ${access.token}` }),
      ...(body !== undefined && { 'content-type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  if (response.ok) return response
  if (response.status >= 500) throw new Error(`Сервер ответил ${response.status}`)
  const { message } = (await response.json()) as { message: string }
  throw new RequestRefused(response.status, message)
}

async function sendForOrder(method: string, path: string, body?: unknown): Promise<ServerOrder> {
  const response = await send(method, path, body)
  return toServerOrder((await response.json()) as OrderResponse)
}

/** Пока счёта нет, экран его не показывает, поэтому пустые поля никуда не выводятся. */
function toServerOrder({ state, invoice, ...order }: OrderResponse): ServerOrder {
  return { state, order: { ...order, invoice: invoice ?? { number: '', filename: '' } } }
}

// Хранилище бывает запрещено настройками браузера: тогда копия заявки живёт до перезагрузки.
function loadAccess(): Access | null {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Access | null
  } catch {
    return null
  }
}

function saveAccess(value: Access) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(value))
  } catch {
    // Работаем с тем, что в памяти.
  }
}

/** Открывает заявку этого посетителя, а если её нет или она удалена — создаёт новую копию. */
export async function openOrder(): Promise<ServerOrder> {
  access ??= loadAccess()
  if (access) {
    try {
      return await sendForOrder('GET', `/orders/${access.id}`)
    } catch (error) {
      if (!(error instanceof RequestRefused) || error.status === 429) throw error
      access = null
    }
  }
  const response = await send('POST', '/demo/orders')
  const { token, order } = (await response.json()) as { token: string; order: OrderResponse }
  access = { id: order.id, token }
  saveAccess(access)
  return toServerOrder(order)
}

/** Решение покупателя. Вместе с ним уходит состояние, которое он видел на экране. */
export function sendDecision(to: StateId, expectedState: StateId): Promise<ServerOrder> {
  const decision = (Object.keys(DECISIONS) as Decision[]).find((key) => DECISIONS[key] === to)
  return sendForOrder('POST', `/orders/${access?.id}/decision`, { decision, expectedState })
}

/** Демо-переключатель. Отдельный маршрут: в настоящем кабинете его не будет. */
export function sendDemoState(state: StateId): Promise<ServerOrder> {
  return sendForOrder('PUT', `/demo/orders/${access?.id}/state`, { state })
}

export async function fetchInvoice(): Promise<Blob> {
  return (await send('GET', `/orders/${access?.id}/invoice`)).blob()
}
