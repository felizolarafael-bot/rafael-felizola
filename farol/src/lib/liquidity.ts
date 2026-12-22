import { formatNumber } from "@/lib/format"
import { loadFred, type Point } from "@/lib/fred"
import type { Quote } from "@/lib/types"

/** 1 a favor do risco, -1 contra, 0 neutro. */
export type Lean = 1 | 0 | -1

export type Gauge = { id: string; label: string; value: string; reading: string; meaning: string; lean: Lean }

export type Wind = "favor" | "contra" | "misto"

export type Liquidity = { gauges: Gauge[]; missing: string[]; wind: Wind | null }

export const WIND_LABEL: Record<Wind, string> = { favor: "Vento a favor", contra: "Vento contra", misto: "Vento misto" }

/** Variação em 21 pregões. */
function month(quote: Quote): number | null {
  const first = quote.spark[0]
  return quote.spark.length < 22 || !first ? null : (quote.price / first - 1) * 100
}

function direction(change: number, limit: number): Lean {
  if (change >= limit) return -1
  if (change <= -limit) return 1
  return 0
}

function moved(change: number): string {
  return `${change >= 0 ? "+" : "−"}${formatNumber(Math.abs(change), 1)}% no mês`
}

function lastPair(a: Point[], b: Point[]): { day: string; a: number; b: number } | null {
  const other = new Map(b.map((point) => [point.day, point.value]))
  const point = a.filter((item) => other.has(item.day)).at(-1)
  return point ? { day: point.day, a: point.value, b: other.get(point.day)! } : null
}

export function buildLiquidity(quotes: Quote[], series: Record<string, Point[] | undefined>): Liquidity {
  const byId = new Map(quotes.map((quote) => [quote.id, quote]))
  const gauges: Gauge[] = []
  const missing: string[] = []

  const market = (id: string, label: string, limit: number, digits: number, up: string, down: string): Lean | null => {
    const quote = byId.get(id)
    const change = quote ? month(quote) : null
    if (!quote || change == null) {
      missing.push(label)
      return null
    }
    const lean = direction(change, limit)
    gauges.push({
      id, label, value: formatNumber(quote.price, digits), reading: moved(change), lean,
      meaning: lean === -1 ? up : lean === 1 ? down : "Sem direção clara no mês.",
    })
    return lean
  }

  const dxy = market("dxy", "DXY", 0.8, 2, "Dólar mais escasso, condições mais apertadas.", "Dólar mais folgado, financiamento mais barato.")
  const move = market("move", "MOVE", 5, 1, "Treasuries mais voláteis, garantia vale menos no repo.", "Treasuries mais estáveis, garantia vale mais no repo.")

  const tga = series.WDTGAL
  const latest = tga?.at(-1)
  const before = tga?.at(-5)
  if (latest && before) {
    const change = (latest.value - before.value) / 1000
    const lean = direction(change, 50)
    gauges.push({
      id: "tga", label: "Conta do Tesouro (TGA)", value: `US$ ${formatNumber(latest.value / 1000, 0)} bi`, lean,
      reading: `${change >= 0 ? "+" : "−"}US$ ${formatNumber(Math.abs(change), 0)} bi em 4 semanas`,
      meaning: lean === -1 ? "O Tesouro está enchendo o caixa e tirando dinheiro do sistema." : lean === 1 ? "O Tesouro está gastando e irrigando o sistema." : "Caixa do Tesouro quase estável.",
    })
  } else missing.push("TGA")

  const pair = series.SOFR && series.EFFR ? lastPair(series.SOFR, series.EFFR) : null
  if (pair) {
    const spread = Math.round((pair.a - pair.b) * 100)
    gauges.push({
      id: "sofr", label: "SOFR − Fed Funds", value: `${spread < 0 ? "−" : ""}${Math.abs(spread)} pb`, lean: spread >= 5 ? -1 : 0,
      reading: `em ${pair.day.split("-").reverse().slice(0, 2).join("/")}`,
      meaning: spread >= 5 ? "Atrito no repo: spread entre os 10% mais altos desde 2018." : "Sem atrito fora do comum no repo.",
    })
  } else missing.push("SOFR")

  const srf = series.RPONTTLD?.at(-1)
  if (srf) {
    gauges.push({
      id: "srf", label: "Repo do Fed (SRF)", value: `US$ ${formatNumber(srf.value, srf.value >= 10 ? 0 : 1)} bi`, lean: srf.value >= 10 ? -1 : 0,
      reading: `em ${srf.day.split("-").reverse().slice(0, 2).join("/")}`,
      meaning: srf.value >= 10 ? "Bancos recorrendo ao Fed: sinal de aperto." : "Válvula de emergência praticamente sem uso.",
    })
  } else missing.push("SRF")

  const wind: Wind | null = dxy == null || move == null ? null : dxy === 1 && move === 1 ? "favor" : dxy === -1 && move === -1 ? "contra" : "misto"

  return { gauges, missing, wind }
}

export async function loadLiquidity(quotes: Quote[], year: number): Promise<Liquidity> {
  const ids = ["WDTGAL", "SOFR", "EFFR", "RPONTTLD"]
  const loaded = await Promise.all(ids.map(async (id) => [id, await loadFred(id, `${year - 1}-10-01`).catch(() => undefined)] as const))
  return buildLiquidity(quotes, Object.fromEntries(loaded))
}
