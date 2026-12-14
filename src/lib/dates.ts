export const today = () => new Date().toISOString().slice(0, 10)

export function fmt(d: string | null | undefined) {
  if (!d) return ''
  const [y, m, day] = d.slice(0, 10).split('-')
  return `${y}.${m}.${day}`
}

/** 다음에 돌아오는 날짜(매년 반복)까지 남은 일수와 그 날짜 */
export function nextOccurrence(date: string, yearly = true) {
  const now = new Date(); now.setHours(0, 0, 0, 0)
  const [y, m, d] = date.split('-').map(Number)
  let next = new Date(yearly ? now.getFullYear() : y, m - 1, d)
  if (yearly && next < now) next = new Date(now.getFullYear() + 1, m - 1, d)
  const days = Math.round((next.getTime() - now.getTime()) / 86400000)
  return { next, days, years: next.getFullYear() - y }
}

export function age(birthday: string) {
  const b = new Date(birthday); const n = new Date()
  let a = n.getFullYear() - b.getFullYear()
  if (n.getMonth() < b.getMonth() || (n.getMonth() === b.getMonth() && n.getDate() < b.getDate())) a--
  return a
}
