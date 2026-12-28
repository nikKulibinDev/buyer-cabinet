import { Type, type Static } from 'typebox'
import { DECISIONS, type Decision } from '../../src/model/decision.ts'
import { STATES, type StateId } from '../../src/model/journey.ts'

/** Схемы проверяют запросы, задают форму ответов и из них же собирается OpenAPI. */

export const State = Type.Unsafe<StateId>(
  Type.Enum(
    STATES.map((state) => state.id),
    { description: 'Состояние заявки' },
  ),
)

const Kopecks = Type.Integer({ description: 'Деньги в целых копейках' })

const itemBase = {
  id: Type.Integer({ description: 'Номер позиции в заявке' }),
  clientName: Type.String(),
  quantity: Type.Integer(),
  unit: Type.String(),
}

const MatchedItem = Type.Object({
  status: Type.Literal('matched'),
  ...itemBase,
  supplierName: Type.String(),
  supplierSku: Type.String(),
  unitPriceKopecks: Kopecks,
  lineTotalKopecks: Kopecks,
  shippingEta: Type.Union([Type.String(), Type.Null()]),
})

const PendingItem = Type.Object(
  { status: Type.Literal('pending'), ...itemBase },
  { description: 'Предложения нет, поэтому нет и полей с ценой' },
)

export const OrderView = Type.Object({
  id: Type.String({ format: 'uuid' }),
  number: Type.String(),
  state: State,
  payer: Type.Object({
    name: Type.String(),
    inn: Type.String(),
    kpp: Type.String(),
    address: Type.String(),
    email: Type.String(),
  }),
  items: Type.Array(Type.Union([MatchedItem, PendingItem])),
  invoice: Type.Union([
    Type.Object({ number: Type.String(), filename: Type.String(), totalKopecks: Kopecks }),
    Type.Null(),
  ]),
  expiresAt: Type.String({ format: 'date-time', description: 'Когда копия заявки будет удалена' }),
})
export type OrderView = Static<typeof OrderView>

export const CreatedOrder = Type.Object({
  token: Type.String({ description: 'Ключ доступа к заявке. Показывается один раз' }),
  order: OrderView,
})
export type CreatedOrder = Static<typeof CreatedOrder>

export const EventView = Type.Object({
  at: Type.String({ format: 'date-time' }),
  actor: Type.Unsafe<'system' | 'buyer' | 'demo'>(Type.Enum(['system', 'buyer', 'demo'])),
  from: Type.Union([State, Type.Null()]),
  to: State,
})
export type EventView = Static<typeof EventView>

export const OrderParams = Type.Object({ id: Type.String({ format: 'uuid' }) })

export const DecisionBody = Type.Object(
  {
    decision: Type.Unsafe<Decision>(
      Type.Enum(Object.keys(DECISIONS), {
        description: 'continue — продолжить с подобранными позициями, keep_searching — искать дальше',
      }),
    ),
    expectedState: Type.Unsafe<StateId>({
      ...State,
      description: 'Состояние, которое покупатель видел на экране, когда принимал решение',
    }),
  },
  { additionalProperties: false },
)

export const StateBody = Type.Object({ state: State }, { additionalProperties: false })

export const ErrorBody = Type.Object({
  code: Type.String({ examples: ['transition_not_allowed'] }),
  message: Type.String({ examples: ['Заявка уже изменилась'] }),
})

export const errors = <Code extends number>(...codes: Code[]) =>
  Object.fromEntries(codes.map((code) => [code, ErrorBody])) as Record<Code, typeof ErrorBody>
