import raw from '../data/order.json'

/** Подобранная позиция: предложение поставщика известно целиком. */
export interface MatchedItem {
  status: 'matched'
  id: number
  clientName: string
  quantity: number
  unit: string
  supplierName: string
  supplierSku: string
  unitPriceKopecks: number
  lineTotalKopecks: number
  shippingEta: string | null
}

/** Позиция без предложения: цены у неё нет, и подставить её нечем — это видно уже по типу. */
export interface PendingItem {
  status: 'pending'
  id: number
  clientName: string
  quantity: number
  unit: string
}

export type OrderItem = MatchedItem | PendingItem

export interface Payer {
  name: string
  inn: string
  kpp: string
  address: string
  email: string
}

export interface Order {
  number: string
  payer: Payer
  invoice: { number: string; filename: string }
  items: OrderItem[]
}

type RawOrder = typeof raw
type RawItem = RawOrder['items'][number]

function parseItem(item: RawItem): OrderItem {
  const base = {
    id: item.id,
    clientName: item.clientName,
    quantity: item.quantity,
    unit: item.unit,
  }
  if (item.status === 'pending') return { status: 'pending', ...base }

  const { supplierName, supplierSku, unitPriceKopecks, lineTotalKopecks } = item
  if (
    supplierName === null ||
    supplierSku === null ||
    unitPriceKopecks === null ||
    lineTotalKopecks === null
  ) {
    throw new Error(`Позиция ${item.id} отмечена как подобранная, но предложение неполное`)
  }
  if (unitPriceKopecks * item.quantity !== lineTotalKopecks) {
    throw new Error(`Позиция ${item.id}: цена × количество не равно сумме`)
  }
  return {
    status: 'matched',
    ...base,
    supplierName,
    supplierSku,
    unitPriceKopecks,
    lineTotalKopecks,
    shippingEta: item.shippingEta,
  }
}

/** Проверяет данные на входе: лучше упасть при загрузке, чем показать покупателю неверную сумму. */
export function parseOrder(source: RawOrder): Order {
  const items = source.items.map(parseItem)
  if (totalKopecks(items) !== source.totalKopecks) {
    throw new Error('Сумма позиций не совпадает с итогом заявки')
  }
  return {
    number: source.number,
    payer: source.payer,
    invoice: source.invoice,
    items,
  }
}

export function isMatched(item: OrderItem): item is MatchedItem {
  return item.status === 'matched'
}

export function totalKopecks(items: OrderItem[]): number {
  return items.filter(isMatched).reduce((sum, item) => sum + item.lineTotalKopecks, 0)
}

/** Сроки отгрузки и сколько позиций в каждом, в порядке появления в заявке. */
export function shippingGroups(items: OrderItem[]): { eta: string; count: number }[] {
  const groups = new Map<string, number>()
  for (const item of items.filter(isMatched)) {
    if (item.shippingEta) groups.set(item.shippingEta, (groups.get(item.shippingEta) ?? 0) + 1)
  }
  return [...groups].map(([eta, count]) => ({ eta, count }))
}

const AFTER_PAYMENT = ' после оплаты'

/** Если все сроки считаются от оплаты, это можно сказать один раз, а не в каждой строке. */
export function etaFromPayment(items: OrderItem[]): boolean {
  return items.filter(isMatched).every((i) => i.shippingEta?.endsWith(AFTER_PAYMENT) ?? true)
}

export function withoutAfterPayment(eta: string): string {
  return eta.endsWith(AFTER_PAYMENT) ? eta.slice(0, -AFTER_PAYMENT.length) : eta
}

export const order = parseOrder(raw)
