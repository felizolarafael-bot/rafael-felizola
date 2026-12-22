export const ZONE = "America/Fortaleza"

const MONTHS = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
]

export function formatNumber(value: number, digits: number): string {
  return new Intl.NumberFormat("pt-BR", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value)
}

export function signedPct(value: number): string {
  const body = formatNumber(Math.abs(value), 2)
  if (value > 0.005) return `+${body}%`
  if (value < -0.005) return `−${body}%`
  return `${body}%`
}

export function signedBps(value: number): string {
  const rounded = Math.round(value)
  if (rounded === 0) return "0 pb"
  return `${rounded > 0 ? "+" : "−"}${formatNumber(Math.abs(rounded), 0)} pb`
}

export function dayKey(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date)
}

export function editionNumber(iso: string): number {
  const [year, month, day] = dayKey(new Date(iso)).split("-").map(Number)
  const current = Date.UTC(year, month - 1, day)
  const start = Date.UTC(2026, 0, 1)
  return Math.round((current - start) / 86_400_000) + 1
}

export function longDate(iso: string): string {
  const formatted = new Intl.DateTimeFormat("pt-BR", {
    timeZone: ZONE,
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(iso))
  return formatted.charAt(0).toUpperCase() + formatted.slice(1)
}

export function clock(iso: string): string {
  const parts = new Intl.DateTimeFormat("pt-BR", {
    timeZone: ZONE,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(iso))
  const hour = parts.find((part) => part.type === "hour")?.value ?? "00"
  const minute = parts.find((part) => part.type === "minute")?.value ?? "00"
  return `${hour}h${minute}`
}

export function bcbStamp(date: Date): string {
  const [year, month, day] = dayKey(date).split("-")
  return `${day}/${month}/${year}`
}

export function shiftDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 86_400_000)
}

export function monthNameFromBcb(stamp: string): string {
  const [, month, year] = stamp.split("/")
  return `${MONTHS[Number(month) - 1]} de ${year}`
}

export function dayNameFromBcb(stamp: string): string {
  const [day, month, year] = stamp.split("/").map(Number)
  return `${day} de ${MONTHS[month - 1]} de ${year}`
}

export function dayNameFromIso(iso: string): string {
  const [year, month, day] = iso.split("-").map(Number)
  return `${day} de ${MONTHS[month - 1]} de ${year}`
}

export function yearInFortaleza(date: Date): number {
  return Number(dayKey(date).slice(0, 4))
}

export function joinList(items: string[]): string {
  if (items.length <= 1) return items[0] ?? ""
  return `${items.slice(0, -1).join(", ")} e ${items[items.length - 1]}`
}

export function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1)
}
