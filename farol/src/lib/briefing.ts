import { dayKey, formatNumber, joinList } from "@/lib/format"
import { nextEvents } from "@/lib/scenarios"
import type { AgendaItem, Facts, Quote } from "@/lib/types"
import type { Mover, Verdict } from "@/lib/verdict"

function capital(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

function opening(verdict: Verdict): string {
  if (!verdict.call) return "Faltam dados para classificar o dia."
  const fired = verdict.triggers.filter((trigger) => trigger.on)
  if (fired.length > 0) return `Risk-off: gatilho ligado, com ${fired.map((trigger) => trigger.text).join("; ")}.`
  const [macro, , day] = verdict.layers
  const stage = macro.vote === 1 ? "o cenário dos EUA ajuda o risco" : macro.vote === -1 ? "o cenário dos EUA pesa contra o risco" : null
  const tape =
    day.vote === 1 ? "os mercados buscam risco hoje" : day.vote === -1 ? "os mercados fogem do risco hoje" : day.vote === 0 ? "os mercados estão sem direção hoje" : null
  const link = macro.vote === day.vote ? "e" : "mas"
  return `${capital(verdict.call)}: ${stage && tape ? `${stage}, ${link} ${tape}` : (stage ?? tape ?? "leitura parcial")}.`
}

function movers(against: Mover | null, favor: Mover | null): string {
  const say = (mover: Mover) => `${mover.prose} (${mover.change})`
  if (against && favor) return `Contra, o que mais pesa é ${say(against)}; a favor, ${say(favor)}.`
  if (against) return `O que mais pesa contra é ${say(against)}.`
  if (favor) return `O que mais ajuda é ${say(favor)}.`
  return ""
}

function nextTest(agenda: AgendaItem[], now: Date): string {
  const high = nextEvents(agenda, now).filter((item) => item.impact === "high" && /Estados Unidos|Brasil/.test(item.country))
  const first = high[0]
  if (!first) return ""
  const same = high.filter((item) => item.dayLabel === first.dayLabel).slice(0, 3)
  const day = /^(Hoje|Amanhã)$/.test(first.dayLabel) ? first.dayLabel.toLowerCase() : `na ${first.dayLabel.toLowerCase()}`
  return `O próximo teste é ${day}: ${joinList(same.map((item) => `${item.title.replace(/, (?:mensal|anual|leitura final|prévia)$/, "")} às ${item.timeLabel}`))}.`
}

/** A tese do dia, em até três frases. */
export function writeThesis(verdict: Verdict, agenda: AgendaItem[], now: Date): string[] {
  return [opening(verdict), movers(verdict.topAgainst, verdict.topFavor), nextTest(agenda, now)].filter(Boolean)
}

function move(quote: Quote, now: Date): string {
  const { changePct } = quote
  const body = formatNumber(Math.abs(changePct), 2)
  const closed = quote.marketTime != null && dayKey(new Date(quote.marketTime)) !== dayKey(now)
  if (Math.abs(changePct) <= 0.08) return closed ? "ficou estável no último pregão" : "está estável"
  if (closed) return `${changePct > 0 ? "subiu" : "caiu"} ${body}% no último pregão`
  return `${changePct > 0 ? "sobe" : "cai"} ${body}%`
}

export function writeBrazil(quotes: Quote[], facts: Facts, now: Date): string[] {
  const find = (id: string) => quotes.find((quote) => quote.id === id)
  const dolar = find("dolar")
  const ibov = find("ibov")
  const market: string[] = []
  if (ibov) market.push(`O Ibovespa ${move(ibov, now)}, aos ${formatNumber(ibov.price, 0)} pontos.`)
  if (dolar) market.push(`O dólar ${move(dolar, now)}, a R$\u00a0${formatNumber(dolar.price, 4)}.`)
  const rates: string[] = []
  if (facts.selic != null) rates.push(`a Selic está em ${formatNumber(facts.selic, 2)}%`)
  if (facts.ipca12 != null) rates.push(`o IPCA em 12 meses, em ${formatNumber(facts.ipca12, 2)}%`)
  if (facts.focusPibNext != null) rates.push(`o Focus projeta PIB de ${formatNumber(facts.focusPibNext, 2)}% em ${facts.nextYear}`)
  return [market.join(" "), rates.length > 0 ? `${capital(joinList(rates))}.` : ""].filter(Boolean)
}
