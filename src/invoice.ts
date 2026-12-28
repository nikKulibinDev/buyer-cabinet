import type { MouseEvent } from 'react'
import { fetchInvoice } from './api.ts'

/** Обычная ссылка не может передать токен в заголовке, поэтому файл запрашиваем сами. */
export async function downloadInvoice(event: MouseEvent<HTMLAnchorElement>) {
  const opensInNewTab = event.ctrlKey || event.metaKey || event.shiftKey
  if (opensInNewTab) return
  event.preventDefault()

  const { href: bundledInvoice, download: filename } = event.currentTarget
  const file = await fetchInvoice().catch(() => null)
  const fileUrl = file && URL.createObjectURL(file)

  const link = document.createElement('a')
  link.href = fileUrl ?? bundledInvoice
  link.download = filename
  link.click()
  // Сразу освобождать нельзя: браузер мог ещё не начать чтение.
  if (fileUrl) setTimeout(() => URL.revokeObjectURL(fileUrl), 60_000)
}
