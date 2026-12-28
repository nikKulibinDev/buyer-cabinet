import { eta, positions, rub } from './format.ts'
import type { JourneyState } from './journey.ts'
import { isMatched, shippingGroups, totalKopecks, type Order } from './order.ts'

export interface StatusCopy {
  headline: string
  now: string
  next: string
  /** Ответ на вопрос «нужно ли мне что-то сделать». */
  action: string
}

/** Тексты состояний. Все числа и названия берутся из заявки, в строках их нет. */
export function statusCopy(state: JourneyState, order: Order): StatusCopy {
  const all = order.items.length
  const ready = order.items.filter(isMatched).length
  const left = order.items.filter((item) => !isMatched(item))
  const leftNames = left.map((item) => `«${item.clientName}»`).join(', ')
  const total = rub(totalKopecks(order.items))
  const shipping = shippingGroups(order.items)
    .map((group) => `${positions(group.count)} — ${eta(group.eta)}`)
    .join(', ')

  switch (state.id) {
    case 'received':
      return {
        headline: 'Заявка принята',
        now: `Мы получили ваш список, в нём ${positions(all)}. Начинаем искать товары у поставщиков.`,
        next: 'Здесь появятся предложенные товары, цены и сроки отгрузки.',
        action: 'От вас ничего не нужно',
      }
    case 'matching':
      return {
        headline: `Подобрали ${ready} из ${all}`,
        now: `Ищем у поставщиков ${leftNames}. Остальные товары уже можно посмотреть.`,
        next: 'Покажем последний товар с ценой, обновим сумму и счёт. Затем попросим подтвердить состав.',
        action: 'От вас ничего не нужно. Если не хотите ждать, продолжите без последней позиции',
      }
    case 'decision':
      return {
        headline: 'Нужно ваше решение',
        now: `Не нашли у поставщиков ${leftNames}. Остальные ${positions(ready)} готовы.`,
        next: 'Если продолжить, сумма и счёт не изменятся, а этот товар подберём отдельно. Если искать дальше, вся заявка подождёт.',
        action: 'Выберите, как поступить с заявкой',
      }
    case 'agreed':
      return {
        headline: 'Состав согласован, ждём оплату',
        now: `Вы подтвердили ${positions(ready)} на ${total}.`,
        next: 'Когда деньги поступят, начнём готовить товары к отгрузке.',
        action: `Оплатите счёт ${order.invoice.number}`,
      }
    case 'paid':
      return {
        headline: 'Оплата получена, готовим отгрузку',
        now: `Собираем оплаченные товары, в заказе ${positions(ready)}.`,
        next: `Отгрузим: ${shipping}.`,
        action: 'От вас ничего не нужно',
      }
    case 'shipped':
      return {
        headline: 'Заказ отгружен',
        now: `Отгрузили все оплаченные товары, в заказе ${positions(ready)}.`,
        next: `Подбираем отдельно ${leftNames}. Когда найдём, предложение появится здесь.`,
        action: 'От вас ничего не нужно',
      }
  }
}

/** Почему в сумме не все позиции и может ли она измениться. */
export function totalNote(state: JourneyState, order: Order): string {
  const left = order.items.filter((item) => !isMatched(item))
  const numbers = left.map((item) => `№\u00a0${item.id}`).join(', ')
  return state.pending === 'separate'
    ? `Позиция ${numbers} в счёт не входит, её подбираем отдельно.`
    : `Счёт выставлен на подобранные товары. У позиции ${numbers} ещё нет цены: когда она появится, сумма изменится, и мы обновим счёт.`
}

/**
 * Подсказки к отдельным позициям — наша редакторская пометка, в исходных данных их нет.
 * Нужны там, где поставщик уточнил то, чего покупатель не указывал.
 */
export const MATCH_NOTES: Record<number, string> = {
  8: 'В заявке не указан класс жёсткости. Предложен SN4, проверьте, что он подходит.',
}
