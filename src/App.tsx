import { downloadInvoice } from './invoice.ts'
import { DemoSwitcher } from './ui/DemoSwitcher.tsx'
import { Items } from './ui/Items.tsx'
import { PayerCard } from './ui/PayerCard.tsx'
import { PaymentCard } from './ui/PaymentCard.tsx'
import { Stages } from './ui/Stages.tsx'
import { StatusCard } from './ui/StatusCard.tsx'
import { LoadingPage, ServerNotice } from './ui/ServerNotice.tsx'
import { useJourney } from './useJourney.ts'

export function App() {
  const journey = useJourney()
  const { state, order, connection, decide, setDemoState } = journey

  if (connection === 'loading') return <LoadingPage />

  return (
    <>
      <div className="page">
        <header className="page-head">
          <h1>Заявка № {order.number}</h1>
          <p>{order.payer.name}</p>
        </header>
        <main>
          <div className="summary">
            <StatusCard state={state} order={order} onDecide={decide} />
            <PaymentCard
              state={state}
              order={order}
              onDownload={connection === 'online' ? downloadInvoice : undefined}
            />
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
      <DemoSwitcher current={state.id} onSelect={setDemoState} />
    </>
  )
}
