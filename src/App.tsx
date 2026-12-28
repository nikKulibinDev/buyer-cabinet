import { downloadFromServer } from './invoice.ts'
import { DemoBar } from './ui/DemoBar.tsx'
import { Items } from './ui/Items.tsx'
import { PayerCard } from './ui/PayerCard.tsx'
import { PaymentCard } from './ui/PaymentCard.tsx'
import { Stages } from './ui/Stages.tsx'
import { StatusCard } from './ui/StatusCard.tsx'
import { LoadingPage, ServerNotice } from './ui/ServerNotice.tsx'
import { useJourney } from './useJourney.ts'

export function App() {
  const journey = useJourney()
  const { state, order, connection, choose, select } = journey

  if (connection === 'loading') return <LoadingPage />

  return (
    <>
      <DemoBar current={state.id} onSelect={select} />
      <div className="page">
        <header className="page-head">
          <h1>Заявка № {order.number}</h1>
          <p>{order.payer.name}</p>
        </header>
        <main onClick={connection === 'online' ? downloadFromServer : undefined}>
          <div className="summary">
            <StatusCard state={state} order={order} onChoose={choose} />
            <PaymentCard state={state} order={order} />
          </div>
          <Stages state={state} />
          <Items state={state} order={order} />
          <PayerCard payer={order.payer} payment={state.payment} />
        </main>
        <footer className="page-foot">
          Учебный прототип. Компании, реквизиты и счёт вымышлены, оплачивать счёт нельзя.
        </footer>
      </div>
      <ServerNotice journey={journey} />
    </>
  )
}
