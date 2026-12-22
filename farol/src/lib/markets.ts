import { getJson } from "@/lib/http"
import { signedBps, signedPct } from "@/lib/format"
import type { Quote } from "@/lib/types"

export type QuoteSpec = {
  id: string
  symbol: string
  label: string
  prose: string
  digits: number
  prefix: string
  suffix: string
}

const SPECS: QuoteSpec[] = [
  { id: "ibov", symbol: "^BVSP", label: "Ibovespa", prose: "o Ibovespa", digits: 0, prefix: "", suffix: "" },
  { id: "dolar", symbol: "BRL=X", label: "Dólar", prose: "o dólar", digits: 4, prefix: "R$ ", suffix: "" },
  { id: "euro", symbol: "EURBRL=X", label: "Euro", prose: "o euro", digits: 4, prefix: "R$ ", suffix: "" },
  { id: "petr", symbol: "PETR4.SA", label: "Petrobras", prose: "a Petrobras", digits: 2, prefix: "R$ ", suffix: "" },
  { id: "vale", symbol: "VALE3.SA", label: "Vale", prose: "a Vale", digits: 2, prefix: "R$ ", suffix: "" },
  { id: "brent", symbol: "BZ=F", label: "Brent", prose: "o Brent", digits: 2, prefix: "US$ ", suffix: "" },
  { id: "ouro", symbol: "GC=F", label: "Ouro", prose: "o ouro", digits: 0, prefix: "US$ ", suffix: "" },
  { id: "spx", symbol: "^GSPC", label: "S&P 500", prose: "o S&P 500", digits: 0, prefix: "", suffix: "" },
  { id: "nasdaq", symbol: "^IXIC", label: "Nasdaq", prose: "o Nasdaq", digits: 0, prefix: "", suffix: "" },
  { id: "dxy", symbol: "DX-Y.NYB", label: "DXY", prose: "o índice do dólar", digits: 2, prefix: "", suffix: "" },
  { id: "us10", symbol: "^TNX", label: "Juro EUA 10 anos", prose: "o juro americano de dez anos", digits: 2, prefix: "", suffix: "%" },
  { id: "vix", symbol: "^VIX", label: "VIX", prose: "o VIX", digits: 2, prefix: "", suffix: "" },
  { id: "move", symbol: "^MOVE", label: "MOVE", prose: "o MOVE", digits: 1, prefix: "", suffix: "" },
  { id: "btc", symbol: "BTC-USD", label: "Bitcoin", prose: "o bitcoin", digits: 0, prefix: "US$ ", suffix: "" },
]

export type YahooChart = {
  chart?: {
    result?: Array<{
      meta?: {
        regularMarketPrice?: number
        regularMarketTime?: number
        gmtoffset?: number
        fulldayChange?: number
      }
      timestamp?: number[]
      indicators?: {
        quote?: Array<{ close?: Array<number | null> }>
      }
    }> | null
  }
}

/** Dia do pregão no fuso da bolsa, para não confundir o fechamento de hoje com o anterior. */
function sessionDay(seconds: number, offset: number): string {
  return new Date((seconds + offset) * 1000).toISOString().slice(0, 10)
}

export type Bar = { close: number; day: string }

export function parseBars(
  payload: YahooChart,
): { bars: Bar[]; price: number; time: number; offset: number; official: number | undefined } | null {
  const result = payload.chart?.result?.[0]
  const meta = result?.meta
  const offset = meta?.gmtoffset ?? 0
  const stamps = result?.timestamp ?? []
  const raw = (result?.indicators?.quote?.[0]?.close ?? []).flatMap((close, index) => {
    const stamp = stamps[index]
    if (typeof close !== "number" || !Number.isFinite(close) || stamp == null) return []
    return [{ close, stamp, day: sessionDay(stamp, offset) }]
  })
  const price = meta?.regularMarketPrice ?? raw.at(-1)?.close
  const time = meta?.regularMarketTime ?? raw.at(-1)?.stamp
  if (price == null || !Number.isFinite(price) || time == null) return null
  return { bars: raw.map(({ close, day }) => ({ close, day })), price, time, offset, official: meta?.fulldayChange }
}

export function parseQuote(spec: QuoteSpec, payload: YahooChart): Quote | null {
  const parsed = parseBars(payload)
  if (!parsed) return null
  const { bars, price, time, offset, official } = parsed

  const today = sessionDay(time, offset)
  const lastClose = bars.filter((bar) => bar.day < today).at(-1)?.close
  // À noite os futuros já negociam o pregão seguinte e o ajuste do dia só aparece na variação oficial da fonte.
  // No câmbio é o contrário: ela conta desde a meia-noite de Londres, e vale o fechamento do dia anterior.
  const isFx = spec.symbol.endsWith("=X")
  const previous = !isFx && typeof official === "number" && Number.isFinite(official) ? price - official : lastClose
  // Sem fechamento anterior não há variação: melhor omitir do que publicar 0%.
  if (!previous) return null

  const changePct = ((price - previous) / previous) * 100
  const spark = [...bars.filter((bar) => bar.day < today).map((bar) => bar.close), price].slice(-22)
  return {
    ...spec,
    price,
    previous,
    changePct,
    changeText: spec.id === "us10" ? signedBps((price - previous) * 100) : signedPct(changePct),
    marketTime: new Date(time * 1000).toISOString(),
    spark,
  }
}

export async function loadQuote(spec: QuoteSpec): Promise<Quote | null> {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(spec.symbol)}?interval=1d&range=3mo`
  return parseQuote(spec, await getJson<YahooChart>(url))
}

export async function loadQuotes(): Promise<Quote[]> {
  const settled = await Promise.all(SPECS.map((spec) => loadQuote(spec).catch(() => null)))
  return settled.filter((quote): quote is Quote => quote != null)
}

export function missingQuotes(quotes: Quote[]): string[] {
  return SPECS.filter((spec) => !quotes.some((quote) => quote.id === spec.id)).map((spec) => spec.label)
}
