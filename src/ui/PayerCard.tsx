import { tidy } from '../model/format.ts'
import type { PaymentStatus } from '../model/journey.ts'
import type { Payer } from '../model/order.ts'

const HINT: Record<PaymentStatus, string> = {
  none: 'На эти реквизиты выставим счёт.',
  unpaid: 'На эти реквизиты выставлен счёт. Проверьте их до оплаты.',
  paid: 'На эти реквизиты выставлен счёт.',
}

export function PayerCard({ payer, payment }: { payer: Payer; payment: PaymentStatus }) {
  return (
    <section className="card payer" aria-labelledby="payer-title">
      <div>
        <h2 id="payer-title">Плательщик</h2>
        <p>{tidy(HINT[payment])}</p>
      </div>
      <dl>
        <div className="wide">
          <dt>Организация</dt>
          <dd>{payer.name}</dd>
        </div>
        <div>
          <dt>ИНН</dt>
          <dd>{payer.inn}</dd>
        </div>
        <div>
          <dt>КПП</dt>
          <dd>{payer.kpp}</dd>
        </div>
        <div>
          <dt>Адрес</dt>
          <dd>{payer.address}</dd>
        </div>
        <div>
          <dt>Почта</dt>
          <dd>{payer.email}</dd>
        </div>
      </dl>
    </section>
  )
}
