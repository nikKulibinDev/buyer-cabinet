import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import raw from './data/order.json'
import { statusCopy } from './model/copy.ts'
import { positions, rub, tidy } from './model/format.ts'
import { DEFAULT_STATE, getState, hasOffer, STATES, stageProgress, STAGES } from './model/journey.ts'
import { allShipAfterPayment, isMatched, staticOrder as order, parseOrder, shippingGroups, totalKopecks } from './model/order.ts'
import { Items } from './ui/Items.tsx'
import { PaymentCard } from './ui/PaymentCard.tsx'
import { StatusCard } from './ui/StatusCard.tsx'

const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/[\s\u00a0\u202f]+/g, ' ')

describe('данные заявки', () => {
  it('итог по 9 оценённым позициям — 131 786 ₽', () => {
    expect(order.items).toHaveLength(10)
    expect(order.items.filter(isMatched)).toHaveLength(9)
    expect(totalKopecks(order.items)).toBe(13178600)
    expect(text(rub(totalKopecks(order.items)))).toBe('131 786 ₽')
  })

  it('не принимает заявку, где сумма не сходится', () => {
    expect(() => parseOrder({ ...raw, totalKopecks: 1 })).toThrow('не совпадает')
    const [first, ...rest] = raw.items
    expect(() =>
      parseOrder({ ...raw, items: [{ ...first, lineTotalKopecks: 1 }, ...rest] } as typeof raw),
    ).toThrow('Позиция 1')
  })

  it('группирует сроки отгрузки', () => {
    expect(shippingGroups(order.items).map((g) => g.count)).toEqual([7, 2])
  })

  it('склоняет позиции и показывает копейки, только если они есть', () => {
    expect([1, 2, 5, 11, 21].map((n) => text(positions(n)))).toEqual([
      '1 позиция',
      '2 позиции',
      '5 позиций',
      '11 позиций',
      '21 позиция',
    ])
    expect(text(rub(150))).toBe('1,50 ₽')
  })
})

describe('вёрстка текста', () => {
  it('короткие слова держатся за следующее, тире — за предыдущее', () => {
    expect(tidy('У позиции и в счёте — 5 дней')).toBe('У\u00a0позиции и\u00a0в\u00a0счёте\u00a0— 5 дней')
  })

  it('«после оплаты» уходит в заголовок, только если так у всех сроков', () => {
    expect(allShipAfterPayment(order.items)).toBe(true)
    const [first, ...rest] = order.items
    const other = { ...first, shippingEta: '3 дня' } as typeof first
    expect(allShipAfterPayment([other, ...rest])).toBe(false)
  })
})

describe('путь заявки', () => {
  it('неизвестное состояние в адресе открывает состояние из данных', () => {
    expect(getState('нет-такого').id).toBe(DEFAULT_STATE)
    expect(getState(null).id).toBe(DEFAULT_STATE)
  })

  it('до оплаты подготовка ждёт, после оплаты идёт', () => {
    expect(stageProgress(getState('agreed'), 'preparing')).toBe('waiting')
    expect(stageProgress(getState('paid'), 'preparing')).toBe('current')
  })

  it('отгруженная заявка закрывает все этапы', () => {
    expect(STAGES.map((s) => stageProgress(getState('shipped'), s.id))).toEqual(
      STAGES.map(() => 'done'),
    )
  })

  it('если решение обязательно, у покупателя есть кнопка или счёт', () => {
    for (const state of STATES.filter((s) => s.action === 'required')) {
      expect(state.choices.length > 0 || state.payment === 'unpaid').toBe(true)
    }
  })
})

describe.each(STATES)('экран: $demoLabel', (state) => {
  const items = text(renderToStaticMarkup(<Items state={state} order={order} />))
  const paymentHtml = renderToStaticMarkup(<PaymentCard state={state} order={order} />)
  const status = text(
    renderToStaticMarkup(<StatusCard state={state} order={order} onDecide={() => {}} />),
  )

  it('неподобранная позиция не выглядит бесплатной или ошибкой', () => {
    expect(items).toContain('Тройник DN160/110 45°')
    expect(items).not.toMatch(/(^|\s)0 ₽|null|undefined|NaN/)
  })

  it('цены и счёт есть только вместе с предложением', () => {
    expect(items.includes('131 786 ₽')).toBe(hasOffer(state))
    expect(paymentHtml.includes('invoice-demo.pdf')).toBe(hasOffer(state))
  })

  it('говорит, что сейчас, что дальше и нужно ли действие', () => {
    const copy = statusCopy(state, order)
    for (const line of [copy.headline, copy.now, copy.next, copy.action]) {
      expect(status).toContain(text(line))
    }
  })
})
