import type { MouseEventHandler } from 'react'
import { totalNote } from '../model/copy.ts'
import { positions, rub, tidy } from '../model/format.ts'
import { hasOffer, type JourneyState, type PaymentStatus } from '../model/journey.ts'
import { matchedCount, totalKopecks, type Order } from '../model/order.ts'

interface Props {
  state: JourneyState
  order: Order
  /** Не задан — ссылка ведёт на файл из сборки. */
  onDownload?: MouseEventHandler<HTMLAnchorElement>
}

const PAYMENT_LABEL: Record<PaymentStatus, string> = {
  none: 'Счёта пока нет',
  unpaid: 'Не оплачено',
  paid: 'Оплачено',
}

export function PaymentCard({ state, order, onDownload }: Props) {
  const offered = hasOffer(state)
  const ready = matchedCount(order.items)
  const payNow = state.waitsForPayment

  return (
    <section className="card payment" aria-labelledby="payment-title">
      <div>
        <div className="payment-head">
          <h2 id="payment-title">Оплата</h2>
          <span className={payNow ? 'badge badge-due' : `badge badge-${state.payment}`}>
            {PAYMENT_LABEL[state.payment]}
          </span>
        </div>
        {offered && (
          <p className="payment-sum">
            <strong>{rub(totalKopecks(order.items))}</strong>
            <span>
              за {ready} из {positions(order.items.length)}
            </span>
          </p>
        )}
      </div>

      {offered ? (
        <div className="payment-side">
          <p className="payment-note">{tidy(totalNote(state, order))}</p>
          {state.payment === 'paid' && (
            <p className="payment-note">
              {tidy('Счёт сформирован до оплаты, поэтому в самом документе стоит «не оплачено».')}
            </p>
          )}
          <a
            className={payNow ? 'button button-main' : 'button'}
            href={`${import.meta.env.BASE_URL}${order.invoice.filename}`}
            onClick={onDownload}
            download={`Счёт ${order.invoice.number}.pdf`}
          >
            Скачать счёт, PDF
          </a>
        </div>
      ) : (
        <p className="payment-empty">Сумму посчитаем, когда подберём товары.</p>
      )}
    </section>
  )
}
