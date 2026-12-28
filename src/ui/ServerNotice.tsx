import type { Journey } from '../useJourney.ts'
import './server-notice.css'

export function LoadingPage() {
  return (
    <div className="page">
      <p className="server-loading" role="status">
        Загружаем заявку…
      </p>
    </div>
  )
}

/** Полоса внизу экрана: видна, только когда с сервером что-то не так или он долго отвечает. */
export function ServerNotice({ journey }: { journey: Journey }) {
  const { connection, busy, refusal, retry } = journey
  const offline = connection === 'offline'

  return (
    <div className="server-notice" role="status">
      {busy ? (
        <p className="server-busy">Связываемся с сервером…</p>
      ) : offline ? (
        <p>
          {refusal || 'Сервер недоступен.'} Показываем учебные данные, выбор не отправляется.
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
