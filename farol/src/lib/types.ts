import type { Change, Score } from "@/lib/history"
import type { Liquidity } from "@/lib/liquidity"
import type { Regime } from "@/lib/regime"
import type { Scenario } from "@/lib/scenarios"
import type { Verdict } from "@/lib/verdict"

export type Desk = "macro" | "geo" | "markets"

export type Quote = {
  id: string
  label: string
  prose: string
  price: number
  previous: number
  changePct: number
  /** Variação pronta para exibir: percentual, ou pontos-base nos juros. */
  changeText: string
  /** Momento do último negócio, quando a fonte informa. */
  marketTime: string | null
  digits: number
  prefix: string
  suffix: string
  spark: number[]
}

export type Stat = {
  id: string
  group: "Juros" | "Inflação" | "Atividade" | "Câmbio"
  label: string
  value: string
  detail: string
}

export type Story = {
  id: string
  title: string
  href: string
  source: string
  excerpt: string
  publishedAt: string | null
  desk: Desk
  /** Por que a notícia importa para os mercados, em uma linha. */
  why: string
}

export type CalendarImpact = "high" | "medium"

export type AgendaItem = {
  id: string
  title: string
  /** Título original da fonte. */
  source: string
  forecast: string
  country: string
  dayLabel: string
  timeLabel: string
  whenLabel: string
  impact: CalendarImpact
  detail: string
  past: boolean
  at: string
}

export type Facts = {
  selic: number | null
  cdiAnnual: number | null
  ipcaMonth: number | null
  ipcaMonthLabel: string | null
  ipca12: number | null
  ptax: number | null
  ptaxLabel: string | null
  focusDate: string | null
  focusIpcaYear: number | null
  focusIpca12m: number | null
  focusPibYear: number | null
  focusPibNext: number | null
  focusSelicNext: number | null
  focusFxYear: number | null
  year: number
  nextYear: number
}

export type Edition = {
  generatedAt: string
  quotes: Quote[]
  stats: Stat[]
  facts: Facts
  desks: Record<Desk, Story[]>
  agenda: AgendaItem[]
  verdict: Verdict
  regime: Regime
  liquidity: Liquidity
  thesis: string[]
  brazil: string[]
  events: AgendaItem[]
  scenarios: Scenario[]
  change: Change | null
  score: Score | null
  warnings: string[]
}
