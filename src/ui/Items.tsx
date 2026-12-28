import { MATCH_NOTES } from '../model/copy.ts'
import { eta, positions, productName, rub } from '../model/format.ts'
import { hasOffer, type JourneyState, type PendingMode } from '../model/journey.ts'
import { isMatched, totalKopecks, type MatchedItem, type Order, type OrderItem } from '../model/order.ts'

interface Props {
  state: JourneyState
  order: Order
}

const PENDING: Record<PendingMode, { title: string; text: string }> = {
  queued: { title: 'Ждёт подбора', text: '' },
  searching: { title: 'Ищем товар', text: 'Цена и срок отгрузки появятся после подбора' },
  notFound: { title: 'Пока не нашли', text: 'Цены нет, в сумму позиция не входит' },
  separate: { title: 'Подбираем отдельно', text: 'В этот счёт позиция не входит' },
}

export function Items({ state, order }: Props) {
  const offered = hasOffer(state)
  const ready = order.items.filter(isMatched).length

  return (
    <section className="items" aria-labelledby="items-title">
      <header className="items-head">
        <h2 id="items-title">Товары</h2>
        {offered && (
          <p>
            Поставщики называют те же товары иначе. Ду и DN — это одно и то же обозначение
            диаметра, а НПВХ — жёсткий ПВХ для труб.
          </p>
        )}
      </header>

      {/* Роли заданы явно: на телефоне строки превращаются в карточки через CSS. */}
      <table role="table" className={offered ? 'table' : 'table table-queued'}>
        <thead role="rowgroup">
          <tr role="row">
            <th role="columnheader">№</th>
            <th role="columnheader">Вы запросили</th>
            <th role="columnheader">{offered ? 'Мы предлагаем' : 'Состояние'}</th>
            <th role="columnheader" className="num">
              Кол-во
            </th>
            {offered && (
              <>
                <th role="columnheader" className="num">
                  Цена
                </th>
                <th role="columnheader" className="num">
                  Сумма
                </th>
                <th role="columnheader">Отгрузка</th>
              </>
            )}
          </tr>
        </thead>
        <tbody role="rowgroup">
          {order.items.map((item) =>
            offered && isMatched(item) ? (
              <MatchedRow key={item.id} item={item} state={state} />
            ) : (
              <PendingRow key={item.id} item={item} mode={state.pending} />
            ),
          )}
        </tbody>
        {offered && (
          <tfoot role="rowgroup">
            <tr role="row">
              <td role="cell" colSpan={5}>
                Итого за {positions(ready)}
              </td>
              <td role="cell" className="num">
                {rub(totalKopecks(order.items))}
              </td>
              <td role="cell">
                {state.pending === 'separate' ? 'По счёту' : 'Предварительно'}
              </td>
            </tr>
          </tfoot>
        )}
      </table>
    </section>
  )
}

function MatchedRow({ item, state }: { item: MatchedItem; state: JourneyState }) {
  const shipped = state.stage === 'shipped'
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
        {note && <span className="offer-note">{note}</span>}
      </td>
      <td role="cell" className="cell-qty num" data-label="Количество">
        {item.quantity}&nbsp;{item.unit}
      </td>
      <td role="cell" className="cell-price num" data-label="Цена">
        {rub(item.unitPriceKopecks)}
      </td>
      <td role="cell" className="cell-sum num" data-label="Сумма">
        {rub(item.lineTotalKopecks)}
      </td>
      <td role="cell" className="cell-eta" data-label="Отгрузка">
        {shipped ? 'Отгружено' : item.shippingEta ? eta(item.shippingEta) : 'Срок уточняем'}
      </td>
    </tr>
  )
}

function PendingRow({ item, mode }: { item: OrderItem; mode: PendingMode }) {
  const pending = PENDING[mode]
  const queued = mode === 'queued'
  return (
    <tr role="row" className={queued ? undefined : 'row-pending'}>
      <td role="cell" className="cell-id">
        {item.id}
      </td>
      <td role="cell" className="cell-client" data-label="Вы запросили">
        {productName(item.clientName)}
      </td>
      <td role="cell" className="cell-offer" data-label={queued ? 'Состояние' : 'Мы предлагаем'}>
        <span className="offer-pending">{pending.title}</span>
      </td>
      <td role="cell" className="cell-qty num" data-label="Количество">
        {item.quantity}&nbsp;{item.unit}
      </td>
      {!queued && (
        <td role="cell" className="cell-pending" colSpan={3}>
          {pending.text}
        </td>
      )}
    </tr>
  )
}
