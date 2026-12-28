import type { MouseEvent } from 'react'
import { fetchInvoice } from './api.ts'

/**
 * Скачивает счёт через API. Обычная ссылка не может передать токен в заголовке, поэтому нажатие
 * на неё перехватываем, а файл запрашиваем сами. Если не вышло, отдаём файл из сборки по той же ссылке.
 */
export function downloadFromServer(event: MouseEvent) {
  const link = (event.target as Element).closest<HTMLAnchorElement>('a[download]')
  if (!link || event.ctrlKey || event.metaKey || event.shiftKey) return
  event.preventDefault()
  void download(link.href, link.download)
}

async function download(fallbackHref: string, filename: string) {
  const file = await fetchInvoice().catch(() => null)
  const url = file && URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url ?? fallbackHref
  link.download = filename
  link.click()
  // Сразу освобождать нельзя: браузер мог ещё не начать чтение.
  if (url) setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
