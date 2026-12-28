/**
 * Путь заявки глазами покупателя.
 *
 * Обработка и оплата — две независимые оси: заявка может быть ещё в подборе,
 * когда счёт уже есть, а оплата не должна выглядеть этапом подбора.
 * Состояние прототипа — это точка на обеих осях.
 */

export const STAGES = [
  { id: 'received', label: 'Заявка принята' },
  { id: 'matching', label: 'Подбор товаров' },
  { id: 'agreement', label: 'Согласование' },
  { id: 'preparing', label: 'Подготовка к отгрузке' },
  { id: 'shipped', label: 'Отгружено' },
] as const

export type StageId = (typeof STAGES)[number]['id']
export type PaymentStatus = 'none' | 'unpaid' | 'paid'
export type StateId = 'received' | 'matching' | 'decision' | 'agreed' | 'paid' | 'shipped'

/** Что сейчас с позицией, у которой нет предложения. */
export type PendingMode = 'queued' | 'searching' | 'notFound' | 'separate'

export interface JourneyState {
  id: StateId
  /** Подпись в демо-переключателе. */
  demoLabel: string
  stage: StageId
  /** Этап ещё не начался и ждёт денег. */
  waitsForPayment?: boolean
  payment: PaymentStatus
  pending: PendingMode
  /** Должен ли покупатель что-то сделать, чтобы заявка пошла дальше. */
  action: 'none' | 'optional' | 'required'
  /** Куда покупатель может перевести заявку сам. */
  choices: { label: string; to: StateId }[]
}

export const STATES: JourneyState[] = [
  {
    id: 'received',
    demoLabel: 'Принята',
    stage: 'received',
    payment: 'none',
    pending: 'queued',
    action: 'none',
    choices: [],
  },
  {
    id: 'matching',
    demoLabel: 'Подбор: 9 из 10',
    stage: 'matching',
    payment: 'unpaid',
    pending: 'searching',
    action: 'optional',
    choices: [{ label: 'Продолжить с 9 позициями', to: 'agreed' }],
  },
  {
    id: 'decision',
    demoLabel: 'Нужно решение',
    stage: 'agreement',
    payment: 'unpaid',
    pending: 'notFound',
    action: 'required',
    choices: [
      { label: 'Продолжить с 9 позициями', to: 'agreed' },
      { label: 'Искать дальше', to: 'matching' },
    ],
  },
  {
    id: 'agreed',
    demoLabel: 'Ждёт оплаты',
    stage: 'preparing',
    waitsForPayment: true,
    payment: 'unpaid',
    pending: 'separate',
    action: 'required',
    choices: [],
  },
  {
    id: 'paid',
    demoLabel: 'Оплачена',
    stage: 'preparing',
    payment: 'paid',
    pending: 'separate',
    action: 'none',
    choices: [],
  },
  {
    id: 'shipped',
    demoLabel: 'Отгружена',
    stage: 'shipped',
    payment: 'paid',
    pending: 'separate',
    action: 'none',
    choices: [],
  },
]

/** Соответствует учебным данным: 9 из 10 подобраны, счёт есть, оплаты нет. */
export const DEFAULT_STATE: StateId = 'matching'

export function getState(id: string | null): JourneyState {
  return STATES.find((state) => state.id === id) ?? STATES.find((s) => s.id === DEFAULT_STATE)!
}

export type StageProgress = 'done' | 'current' | 'waiting' | 'next'

export function stageProgress(state: JourneyState, stage: StageId): StageProgress {
  const current = STAGES.findIndex((s) => s.id === state.stage)
  const index = STAGES.findIndex((s) => s.id === stage)
  if (index < current) return 'done'
  if (index > current) return 'next'
  if (state.waitsForPayment) return 'waiting'
  // Последний этап — это результат, а не процесс: дальше идти некуда.
  return index === STAGES.length - 1 ? 'done' : 'current'
}

/** Цены и счёт появляются вместе с предложением. */
export function hasOffer(state: JourneyState): boolean {
  return state.payment !== 'none'
}
