import type { Journey } from '../useJourney.ts'

export function LoadingPage() {
  return (
    <div className="page">
      <p className="server-loading" role="status">
        Загружаем заявку…
      </p>
    </div>
  )
}

export function ServerNotice({ journey }: { journey: Journey }) {
  const { connection, busy, refusal, retry } = journey
  const offline = connection === 'offline'

  return (
    <div className="server-notice" role="status">
      {busy ? (
        <p className="server-busy">Связываемся с сервером…</p>
      ) : offline ? (
        <p>
          {refusal || 'Сервер недоступен.'} Выбор не отправляется.
          <button type="button" onClick={retry}>
            Повторить
          </button>
        </p>
      ) : (
        refusal && <p>{refusal}</p>
      )}
    </div>
  )
}
