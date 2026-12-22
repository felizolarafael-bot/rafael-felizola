import { BRAZIL_EVENTS } from "@/lib/agenda-brasil"
import { clock, dayKey } from "@/lib/format"
import { getJson } from "@/lib/http"
import type { AgendaItem, CalendarImpact } from "@/lib/types"

type CalendarRow = {
  title?: string
  country?: string
  date?: string
  impact?: string
  forecast?: string
  previous?: string
  actual?: string
}

const COUNTRIES: Record<string, string> = {
  USD: "Estados Unidos",
  EUR: "Zona do euro",
  GBP: "Reino Unido",
  JPY: "Japão",
  CNY: "China",
  CAD: "Canadá",
  AUD: "Austrália",
  CHF: "Suíça",
  BRL: "Brasil",
  NZD: "Nova Zelândia",
}

const TITLES: Record<string, string> = {
  "Non-Farm Employment Change": "Criação de vagas, payroll",
  "Unemployment Rate": "Taxa de desemprego",
  "Federal Funds Rate": "Juros do Fed",
  "FOMC Statement": "Comunicado do FOMC",
  "FOMC Economic Projections": "Projeções do FOMC",
  "FOMC Press Conference": "Coletiva do FOMC",
  "CPI y/y": "Inflação ao consumidor, anual",
  "CPI m/m": "Inflação ao consumidor, mensal",
  "Core CPI m/m": "Núcleo da inflação, mensal",
  "Core CPI y/y": "Núcleo da inflação, anual",
  "Core PPI m/m": "Núcleo do PPI, mensal",
  "PPI m/m": "Inflação ao produtor, mensal",
  "GDP q/q": "PIB trimestral",
  "Advance GDP q/q": "PIB trimestral, prévia",
  "Retail Sales m/m": "Vendas no varejo, mensal",
  "Core Retail Sales m/m": "Varejo sem automóveis, mensal",
  "ISM Manufacturing PMI": "PMI industrial",
  "ISM Services PMI": "PMI de serviços",
  "Crude Oil Inventories": "Estoques de petróleo",
  "ECB Press Conference": "Coletiva do BCE",
  "Main Refinancing Rate": "Juros do BCE",
  "Deposit Facility Rate": "Taxa de depósito do BCE",
  "Official Bank Rate": "Juros do Banco da Inglaterra",
  "Monetary Policy Summary": "Resumo de política monetária",
  "MPC Official Bank Rate Votes": "Votos do Comitê de Política Monetária",
  "BOJ Policy Rate": "Juros do Banco do Japão",
  "BoJ Policy Rate": "Juros do Banco do Japão",
  "BOJ Press Conference": "Coletiva do Banco do Japão",
  "Monetary Policy Statement": "Comunicado de política monetária",
  "Employment Change": "Variação do emprego",
  "Trade Balance": "Balança comercial",
  "Interest Rate Decision": "Decisão de juros",
  "Average Earnings Index 3m/y": "Salários médios, 3 meses anualizados",
  "Flash Manufacturing PMI": "PMI industrial, prévia",
  "Flash Services PMI": "PMI de serviços, prévia",
  "French Flash Manufacturing PMI": "PMI industrial da França, prévia",
  "French Flash Services PMI": "PMI de serviços da França, prévia",
  "German Flash Manufacturing PMI": "PMI industrial da Alemanha, prévia",
  "German Flash Services PMI": "PMI de serviços da Alemanha, prévia",
  "Median CPI y/y": "CPI mediana, anual",
  "Trimmed CPI y/y": "CPI aparado, anual",
  "CB Consumer Confidence": "Confiança do consumidor",
  "Prelim UoM Consumer Sentiment": "Confiança do consumidor de Michigan, prévia",
  "Revised UoM Consumer Sentiment": "Confiança do consumidor de Michigan, final",
  "Core PCE Price Index m/m": "Núcleo do PCE, mensal",
  "Core PCE Price Index y/y": "Núcleo do PCE, anual",
  "GDP m/m": "PIB mensal",
  "Prelim GDP q/q": "PIB trimestral, segunda leitura",
  "Final GDP q/q": "PIB trimestral, leitura final",
  "Final GDP Price Index q/q": "Deflator do PIB, leitura final",
  "Prelim GDP Price Index q/q": "Deflator do PIB, segunda leitura",
  "Advance GDP Price Index q/q": "Deflator do PIB, prévia",
  "Tokyo Core CPI y/y": "Núcleo da inflação de Tóquio, anual",
  "Unemployment Claims": "Pedidos de seguro-desemprego",
  "ADP Non-Farm Employment Change": "Vagas no setor privado, ADP",
  "JOLTS Job Openings": "Vagas abertas, JOLTS",
  "Average Hourly Earnings m/m": "Salário médio por hora, mensal",
  "Durable Goods Orders m/m": "Encomendas de bens duráveis, mensal",
  "Core Durable Goods Orders m/m": "Bens duráveis sem transporte, mensal",
  "FOMC Meeting Minutes": "Ata do Fed",
  "Pending Home Sales m/m": "Vendas pendentes de casas, mensal",
  "New Home Sales": "Vendas de casas novas",
  "Existing Home Sales": "Vendas de casas usadas",
  "Building Permits": "Licenças de construção",
  "Empire State Manufacturing Index": "Índice industrial de Nova York",
  "Philly Fed Manufacturing Index": "Índice industrial da Filadélfia",
  "Chicago PMI": "PMI de Chicago",
  "Manufacturing PMI": "PMI industrial",
  "Non-Manufacturing PMI": "PMI de serviços",
  "BOC Gov Macklem Speaks": "Discurso do presidente do Banco do Canadá",
}

const BANKS: Record<string, string> = {
  BOJ: "do Banco do Japão",
  ECB: "do Banco Central Europeu",
  BOE: "do Banco da Inglaterra",
  RBA: "do banco central da Austrália",
  RBNZ: "do banco central da Nova Zelândia",
  SNB: "do banco central da Suíça",
  FOMC: "do Fed",
  FED: "do Fed",
}

function translate(title: string): string {
  if (TITLES[title]) return TITLES[title]
  if (/boj policy rate/i.test(title)) return "Juros do Banco do Japão"
  const speech = title.match(/^(BOJ|ECB|BOE|RBA|RBNZ|SNB|FOMC|Fed)\b.*?(\S+) Speaks$/i)
  if (speech) return `Fala de ${speech[2]}, ${BANKS[speech[1].toUpperCase()]}`
  return title
    .replace(/\by\/y\b/g, "anual")
    .replace(/\bm\/m\b/g, "mensal")
    .replace(/\bq\/q\b/g, "trimestral")
}

function cleanFigure(value: string | undefined): string {
  const trimmed = (value ?? "").trim()
  if (!trimmed) return ""
  if (trimmed.startsWith("<")) return `abaixo de ${trimmed.slice(1).trim()}`
  if (trimmed.startsWith(">")) return `acima de ${trimmed.slice(1).trim()}`
  return trimmed
}

function impactOf(value: string | undefined): CalendarImpact | null {
  const key = (value ?? "").toLowerCase()
  if (key === "high") return "high"
  if (key === "medium") return "medium"
  return null
}

function dayLabel(at: string, now: Date): string {
  const eventDay = dayKey(new Date(at))
  const today = dayKey(now)
  const tomorrow = dayKey(new Date(now.getTime() + 86_400_000))
  if (eventDay === today) return "Hoje"
  if (eventDay === tomorrow) return "Amanhã"
  const formatted = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Fortaleza",
    weekday: "long",
    day: "numeric",
    month: "short",
  }).format(new Date(at))
  return formatted.charAt(0).toUpperCase() + formatted.slice(1).replace(".", "")
}

function timeLabel(at: string, past: boolean, actual: string): string {
  const hour = clock(at)
  if (actual) return `${hour} · divulgado`
  return past ? `${hour} · já passou` : hour
}

function comma(value: string): string {
  return value.replace(/(\d)\.(\d)/g, "$1,$2")
}

function detail(actual: string, forecast: string, previous: string): string {
  const parts: string[] = []
  if (actual) parts.push(`atual ${comma(actual)}`)
  if (forecast) parts.push(`projeção ${comma(forecast)}`)
  if (previous) parts.push(`anterior ${comma(previous)}`)
  return parts.join(" · ")
}

/** Domingo da semana corrente, à meia-noite de Fortaleza. */
function sundayOf(now: Date): number {
  const midnight = Date.parse(`${dayKey(now)}T00:00:00-03:00`)
  return midnight - new Date(midnight).getUTCDay() * 86_400_000
}

export async function loadAgenda(now: Date): Promise<{ items: AgendaItem[]; failed: boolean }> {
  const rows = await getJson<CalendarRow[]>("https://nfs.faireconomy.media/ff_calendar_thisweek.json").catch(() => null)
  return Array.isArray(rows)
    ? { items: buildAgenda(rows, now), failed: false }
    : { items: buildAgenda([], now), failed: true }
}

function brazilItems(start: number, end: number, now: Date): AgendaItem[] {
  return BRAZIL_EVENTS.flatMap((event) => {
    const parsed = Date.parse(event.at)
    if (parsed < start || parsed >= end) return []
    const at = new Date(parsed).toISOString()
    const past = parsed < now.getTime()
    const time = timeLabel(at, past, "")
    return [
      {
        id: `BRL-${event.at}-${event.title}`,
        title: event.title,
        source: event.title,
        forecast: "",
        country: "Brasil",
        dayLabel: dayLabel(at, now),
        timeLabel: time,
        whenLabel: `${dayLabel(at, now)}, ${time}`,
        impact: event.impact,
        detail: event.detail,
        past,
        at,
      },
    ]
  })
}

export function buildAgenda(rows: CalendarRow[], now: Date): AgendaItem[] {
  const weekStart = rows
    .map((row) => Date.parse(row.date ?? ""))
    .filter((value) => Number.isFinite(value))
    .sort((a, b) => a - b)[0]
  const start = Number.isFinite(weekStart)
    ? Date.parse(`${dayKey(new Date(weekStart!))}T00:00:00-03:00`)
    : sundayOf(now)
  const end = start + 7 * 86_400_000

  const abroad = rows
    .flatMap((row) => {
      const impact = impactOf(row.impact)
      const country = COUNTRIES[row.country ?? ""]
      if (!impact || !country || !row.date || !row.title) return []
      const parsed = Date.parse(row.date)
      if (!Number.isFinite(parsed) || parsed < start || parsed >= end) return []
      const at = new Date(parsed).toISOString()
      const past = parsed < now.getTime()
      const actual = cleanFigure(row.actual)
      const forecast = cleanFigure(row.forecast)
      const previous = cleanFigure(row.previous)
      const item: AgendaItem = {
        id: `${row.country}-${row.date}-${row.title}`,
        title: translate(row.title),
        source: row.title,
        forecast,
        country,
        dayLabel: dayLabel(at, now),
        timeLabel: timeLabel(at, past, actual),
        whenLabel: `${dayLabel(at, now)}, ${timeLabel(at, past, actual)}`,
        impact,
        detail: detail(actual, forecast, previous),
        past,
        at,
      }
      return [item]
    })
    .filter((item, index, items) => items.findIndex((other) => other.id === item.id) === index)

  return [...abroad, ...brazilItems(start, end, now)].sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
}
