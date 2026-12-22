import { loadFred, type Point } from "@/lib/fred"
import { formatNumber } from "@/lib/format"

export type Quadrant = "q1" | "q2" | "q3" | "q4"
export type Axis = "inflation" | "growth"

export type Marker = {
  id: string
  axis: Axis
  label: string
  /** O que se compara, em uma linha. */
  basis: string
  now: string
  before: string
  /** Verdadeiro quando inflação ou crescimento está acelerando. */
  up: boolean
}

export type Caps = { spx: number; ouro: number; btc: number; caixa: number }

export type Regime = {
  markers: Marker[]
  missing: string[]
  inflationUp: boolean | null
  growthUp: boolean | null
  quadrant: Quadrant | null
}

export type QuadrantInfo = {
  id: Quadrant
  code: string
  title: string
  growthUp: boolean
  inflationUp: boolean
  mood: string
  allocation: string
  caps: Caps
  /** Média do mês seguinte e % de meses negativos, set/2004 a dez/2026. */
  history: { months: number; spx: number; spxNegative: number; ouro: number }
}

const FULL: Caps = { spx: 60, ouro: 30, btc: 10, caixa: 0 }
/** Metade em S&P e bitcoin; o ouro mantém o teto por ser proteção. */
const HALF: Caps = { spx: 30, ouro: 30, btc: 5, caixa: 35 }

export const QUADRANTS: QuadrantInfo[] = [
  {
    id: "q1", code: "Q1", title: "Goldilocks", growthUp: true, inflationUp: false,
    mood: "Risk-on máximo",
    allocation: "Exposição maior a ações e bitcoin.",
    caps: FULL,
    history: { months: 55, spx: 1.8, spxNegative: 31, ouro: 1.4 },
  },
  {
    id: "q2", code: "Q2", title: "Reflação", growthUp: true, inflationUp: true,
    mood: "Risk-on cíclico",
    allocation: "Ações cíclicas, commodities industriais, energia e recursos básicos.",
    caps: FULL,
    history: { months: 94, spx: 0.5, spxNegative: 37, ouro: 0.2 },
  },
  {
    id: "q3", code: "Q3", title: "Estagflação", growthUp: false, inflationUp: true,
    mood: "Risk-off inflacionário",
    allocation: "Ouro e T-bills curtos; redução forte em ações.",
    caps: HALF,
    history: { months: 45, spx: -0.6, spxNegative: 40, ouro: 0.7 },
  },
  {
    id: "q4", code: "Q4", title: "Deflação", growthUp: false, inflationUp: false,
    mood: "Risk-off severo",
    allocation: "T-bills curtos e caixa em dólar; preservar capital.",
    caps: HALF,
    history: { months: 74, spx: 1.9, spxNegative: 26, ouro: 1.8 },
  },
]

export function quadrantInfo(id: Quadrant | null): QuadrantInfo | null {
  return QUADRANTS.find((item) => item.id === id) ?? null
}

type Monthly = Map<string, number>

function shift(month: string, delta: number): string {
  const [year, index] = month.split("-").map(Number)
  const total = year * 12 + index - 1 + delta
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}`
}

export function monthly(points: Point[]): Monthly {
  const groups = new Map<string, number[]>()
  for (const { day, value } of points) {
    const month = day.slice(0, 7)
    groups.set(month, [...(groups.get(month) ?? []), value])
  }
  return new Map([...groups].map(([month, values]) => [month, values.reduce((a, b) => a + b, 0) / values.length]))
}

/** Valor do mês ou, se ele não foi publicado (como out/2025), o anterior mais próximo. */
function at(series: Monthly, month: string): number {
  for (let back = 0; back < 3; back += 1) {
    const value = series.get(shift(month, -back))
    if (value != null) return value
  }
  throw new Error(`Sem dado perto de ${month}`)
}

function yoy(series: Monthly, month: string): number {
  return (at(series, month) / at(series, shift(month, -12)) - 1) * 100
}

function mean(series: Monthly, month: string, months: number): number {
  let sum = 0
  for (let back = 0; back < months; back += 1) sum += at(series, shift(month, -back))
  return sum / months
}

const pct = (value: number, digits = 1) => `${formatNumber(value, digits)}%`

type Spec = { id: string; axis: Axis; label: string; basis: string; read: (series: Monthly, last: string) => Pick<Marker, "now" | "before" | "up"> }

function yearly(series: Monthly, last: string) {
  const now = yoy(series, last)
  const before = yoy(series, shift(last, -6))
  return { now: pct(now, 2), before: pct(before, 2), up: now > before }
}

const SPECS: Spec[] = [
  { id: "CPIAUCNS", axis: "inflation", label: "CPI cheio", basis: "12 meses, contra seis meses antes", read: yearly },
  { id: "CPILFENS", axis: "inflation", label: "Núcleo do CPI", basis: "12 meses, contra seis meses antes", read: yearly },
  {
    id: "T10YIE", axis: "inflation", label: "Inflação implícita", basis: "10 anos, contra seis meses antes",
    read: (series, last) => {
      const now = at(series, last)
      const before = at(series, shift(last, -6))
      return { now: pct(now, 2), before: pct(before, 2), up: now > before }
    },
  },
  { id: "INDPRO", axis: "growth", label: "Produção industrial", basis: "12 meses, contra seis meses antes", read: yearly },
  {
    id: "PAYEMS", axis: "growth", label: "Emprego", basis: "ritmo de 3 meses anualizado, contra 12 meses",
    read: (series, last) => {
      const now = ((at(series, last) / at(series, shift(last, -3))) ** 4 - 1) * 100
      const before = yoy(series, last)
      return { now: pct(now, 2), before: pct(before, 2), up: now > before }
    },
  },
  {
    id: "ICSA", axis: "growth", label: "Pedidos de seguro-desemprego", basis: "média de 3 meses, contra 12; menos pedidos é melhor",
    read: (series, last) => {
      const now = mean(series, last, 3)
      const before = mean(series, last, 12)
      return { now: `${formatNumber(now / 1000, 0)} mil`, before: `${formatNumber(before / 1000, 0)} mil`, up: now < before }
    },
  },
]

function majority(markers: Marker[], axis: Axis): boolean | null {
  const votes = markers.filter((marker) => marker.axis === axis)
  const up = votes.filter((marker) => marker.up).length
  if (up >= 2) return true
  if (votes.length - up >= 2) return false
  return null
}

export function buildRegime(series: Record<string, Point[] | undefined>): Regime {
  const missing: string[] = []
  const markers = SPECS.flatMap((spec): Marker[] => {
    try {
      const points = monthly(series[spec.id] ?? [])
      const last = [...points.keys()].sort().at(-1)
      if (!last) throw new Error("vazio")
      return [{ id: spec.id, axis: spec.axis, label: spec.label, basis: spec.basis, ...spec.read(points, last) }]
    } catch {
      missing.push(spec.label)
      return []
    }
  })
  const inflationUp = majority(markers, "inflation")
  const growthUp = majority(markers, "growth")
  const quadrant =
    inflationUp == null || growthUp == null
      ? null
      : (QUADRANTS.find((item) => item.growthUp === growthUp && item.inflationUp === inflationUp)?.id ?? null)
  return { markers, missing, inflationUp, growthUp, quadrant }
}

export async function loadRegime(year: number): Promise<Regime> {
  const loaded = await Promise.all(
    SPECS.map(async (spec) => [spec.id, await loadFred(spec.id, `${year - 3}-01-01`).catch(() => undefined)] as const),
  )
  return buildRegime(Object.fromEntries(loaded))
}
