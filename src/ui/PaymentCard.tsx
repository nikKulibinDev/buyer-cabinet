import { totalNote } from '../model/copy.ts'
import { positions, rub } from '../model/format.ts'
import { hasOffer, type JourneyState, type PaymentStatus } from '../model/journey.ts'
import { isMatched, totalKopecks, type Order } from '../model/order.ts'

interface Props {
  state: JourneyState
  order: Order
}

const PAYMENT_LABEL: Record<PaymentStatus, string> = {
  none: 'Счёта пока нет',
  unpaid: 'Не оплачено',
  paid: 'Оплачено',
}

export function PaymentCard({ state, order }: Props) {
  const offered = hasOffer(state)
  const ready = order.items.filter(isMatched).length
  // Счёт есть и во время подбора, но торопить с оплатой нужно только после согласования.
  const payNow = state.payment === 'unpaid' && state.waitsForPayment

  return (
    <section className="card payment" aria-labelledby="payment-title">
      <div className="payment-head">
        <h2 id="payment-title">Оплата</h2>
        <span className={payNow ? 'badge badge-due' : `badge badge-${state.payment}`}>{PAYMENT_LABEL[state.payment]}</span>
      </div>

      {offered ? (
        <p className="payment-sum">
          <strong>{rub(totalKopecks(order.items))}</strong>
          <span>
            за {ready} из {positions(order.items.length)}
          </span>
        </p>
      ) : (
        <p className="payment-empty">Сумму посчитаем, когда подберём товары.</p>
      )}

      {/* Каждый отрезок — позиция заявки: видно, что сумма собрана не из всех. */}
      <div className="pipe" aria-hidden="true">
        {order.items.map((item) => (
          <i key={item.id} className={offered && isMatched(item) ? 'full' : undefined} />
        ))}
      </div>

      {offered && (
        <>
          <p className="payment-note">{totalNote(state, order)}</p>
          <a
            className={payNow ? 'button button-main' : 'button'}
            href={`${import.meta.env.BASE_URL}${order.invoice.filename}`}
            download={`Счёт ${order.invoice.number}.pdf`}
          >
            Скачать счёт, PDF
          </a>
          {state.payment === 'paid' && (
            <p className="payment-hint">
              Счёт сформирован до оплаты, поэтому в самом документе стоит «не оплачено».
            </p>
          )}
        </>
      )}
    </section>
  )
}
