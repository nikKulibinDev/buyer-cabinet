const whole = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 })
const exact = new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 2 })

/** Деньги хранятся в целых копейках. Копейки показываем, только когда они есть. */
export function rub(kopecks: number): string {
  const format = kopecks % 100 === 0 ? whole : exact
  return `${format.format(kopecks / 100)}\u00a0₽`
}

export function positions(count: number): string {
  const tens = count % 100
  const ones = count % 10
  if (tens >= 11 && tens <= 14) return `${count}\u00a0позиций`
  if (ones === 1) return `${count}\u00a0позиция`
  if (ones >= 2 && ones <= 4) return `${count}\u00a0позиции`
  return `${count}\u00a0позиций`
}

/** «2-3 рабочих дня» → «2–3 рабочих дня»: в диапазоне нужно тире. */
export function eta(text: string): string {
  return text.replace(/(\d)-(\d)/g, '$1–$2')
}

/** Короткое слово не висит в конце строки, тире не начинает новую. */
export function tidy(text: string): string {
  return text.replace(/(?<=^|[\s«(])([а-яё]{1,2})\s/gi, '$1\u00a0').replace(/\s—/g, '\u00a0—')
}

/** Не даёт оторвать единицу от числа при переносе: «3000 мм», «3 м». */
export function productName(text: string): string {
  return text.replace(/(\d) (мм|м)(?=$|[\s,])/g, '$1\u00a0$2')
}
