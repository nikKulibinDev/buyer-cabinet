/** Ожидаемая ошибка: уходит клиенту как `{ code, message }`. Всё остальное — 500 без подробностей. */
export class ApiError extends Error {
  readonly statusCode: number
  readonly code: string

  constructor(statusCode: number, code: string, message: string) {
    super(message)
    this.statusCode = statusCode
    this.code = code
  }
}
