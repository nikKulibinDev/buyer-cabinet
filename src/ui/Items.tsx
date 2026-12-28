import { MATCH_NOTES } from '../model/copy.ts'
import { formatEta, positions, productName, rub, tidy } from '../model/format.ts'
import { hasOffer, type JourneyState, type PendingMode } from '../model/journey.ts'
import {
  allShipAfterPayment,
  isMatched,
  matchedCount,
  totalKopecks,
  withoutAfterPayment,
  type MatchedItem,
  type Order,
  type OrderItem,
} from '../model/order.ts'

interface Props {
  state: JourneyState
  order: Order
}

const PENDING_TEXT: Record<PendingMode, { title: string; text: string }> = {
  searching: { title: 'Ищем товар', text: 'Цена и срок появятся после подбора' },
  notFound: { title: 'Пока не нашли', text: 'Цены нет, в сумму позиция не входит' },
  separate: { title: 'Подбираем отдельно', text: 'В этот счёт позиция не входит' },
}

export function Items({ state, order }: Props) {
  return (
    <section className="items" aria-labelledby="items-title">
      <header className="items-head">
        <h2 id="items-title">Товары</h2>
        <p>
          {tidy(
            hasOffer(state)
              ? 'Поставщики называют те же товары иначе. Ду и DN — это одно и то же обозначение диаметра, а НПВХ — жёсткий ПВХ для труб.'
              : 'Все позиции ждут подбора. Цены и сроки отгрузки появятся здесь.',
          )}
        </p>
      </header>
      {hasOffer(state) ? <OfferTable state={state} order={order} /> : <RequestTable order={order} />}
    </section>
  )
}

/* Роли заданы явно: на узком экране CSS меняет display, и без них скринридер потерял бы таблицу. */

/** До подбора колонки цены и суммы были бы пустыми, поэтому таблица отдельная. */
function RequestTable({ order }: { order: Order }) {
  return (
    <table role="table" className="table table-request">
      <thead role="rowgroup">
        <tr role="row">
          <th role="columnheader" className="cell-id">
            №
          </th>
          <th role="columnheader">Вы запросили</th>
          <th role="columnheader" className="cell-qty">
            Кол-во
          </th>
        </tr>
      </thead>
      <tbody role="rowgroup">
        {order.items.map((item) => (
          <tr role="row" key={item.id}>
            <td role="cell" className="cell-id">
              {item.id}
            </td>
            <td role="cell" className="cell-client">
              {productName(item.clientName)}
            </td>
            <td role="cell" className="cell-qty">
              {item.quantity}&nbsp;{item.unit}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function OfferTable({ state, order }: Props) {
  const ready = matchedCount(order.items)
  const shipped = state.stage === 'shipped'
  const afterPaymentInHeader = !shipped && allShipAfterPayment(order.items)
  const etaLabel = afterPaymentInHeader ? 'Отгрузка после\u00a0оплаты' : 'Отгрузка'
  const etaText = (item: MatchedItem) => {
    if (shipped) return 'Отгружено'
    if (!item.shippingEta) return 'Срок уточняем'
    return formatEta(afterPaymentInHeader ? withoutAfterPayment(item.shippingEta) : item.shippingEta)
  }

  return (
    <table role="table" className="table">
      <thead role="rowgroup">
        <tr role="row">
          <th role="columnheader" className="cell-id">
            №
          </th>
          <th role="columnheader" className="cell-client">
            Вы запросили
          </th>
          <th role="columnheader">Мы предлагаем</th>
          <th role="columnheader" className="cell-qty num">
            Кол-во
          </th>
          <th role="columnheader" className="cell-price num">
            Цена
          </th>
          <th role="columnheader" className="cell-sum num">
            Сумма
          </th>
          <th role="columnheader" className="cell-eta">
            {etaLabel}
          </th>
        </tr>
      </thead>
      <tbody role="rowgroup">
        {order.items.map((item) =>
          isMatched(item) ? (
            <MatchedRow
              key={item.id}
              item={item}
              state={state}
              etaLabel={etaLabel}
              etaText={etaText(item)}
            />
          ) : (
            state.pending && <PendingRow key={item.id} item={item} mode={state.pending} />
          ),
        )}
      </tbody>
      <tfoot role="rowgroup">
        <tr role="row">
          <td role="cell" colSpan={3}>
            Итого за {positions(ready)}
          </td>
          <td role="cell" colSpan={3} className="total num">
            {rub(totalKopecks(order.items))}
          </td>
          <td role="cell" className="total-note">
            {state.pending === 'separate' ? 'По счёту' : 'Предварительно'}
          </td>
        </tr>
      </tfoot>
    </table>
  )
}

interface MatchedRowProps {
  item: MatchedItem
  state: JourneyState
  etaLabel: string
  etaText: string
}

function MatchedRow({ item, state, etaLabel, etaText }: MatchedRowProps) {
  // После согласования состава просить «проверьте» уже поздно.
  const note = state.pending === 'separate' ? undefined : MATCH_NOTES[item.id]
  return (
    <tr role="row">
      <td role="cell" className="cell-id">
        {item.id}
      </td>
      <td role="cell" className="cell-client" data-label="Вы запросили">
        {productName(item.clientName)}
      </td>
      <td role="cell" className="cell-offer" data-label="Мы предлагаем">
        <span className="offer-name">{productName(item.supplierName)}</span>
        <span className="offer-sku">Артикул {item.supplierSku}</span>
        {note && <span className="offer-note">{tidy(note)}</span>}
      </td>
      <td role="cell" className="cell-qty num">
        {item.quantity}&nbsp;{item.unit}
      </td>
      <td role="cell" className="cell-price num">
        {rub(item.unitPriceKopecks)}
      </td>
      <td role="cell" className="cell-sum num">
        {rub(item.lineTotalKopecks)}
      </td>
      <td role="cell" className="cell-eta" data-label={etaLabel}>
        {etaText}
      </td>
    </tr>
  )
}

function PendingRow({ item, mode }: { item: OrderItem; mode: PendingMode }) {
  const { title, text } = PENDING_TEXT[mode]
  return (
    <tr role="row" className={`row-pending row-${mode}`}>
      <td role="cell" className="cell-id">
        {item.id}
      </td>
      <td role="cell" className="cell-client" data-label="Вы запросили">
        {productName(item.clientName)}
      </td>
      <td role="cell" className="cell-offer" data-label="Мы предлагаем">
        <span className="offer-name">{title}</span>
      </td>
      <td role="cell" className="cell-qty num">
        {item.quantity}&nbsp;{item.unit}
      </td>
      <td role="cell" className="cell-pending" colSpan={3}>
        {tidy(text)}
      </td>
    </tr>
  )
}
