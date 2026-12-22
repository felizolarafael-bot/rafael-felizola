import { dayKey, formatNumber } from "@/lib/format"
import type { Liquidity } from "@/lib/liquidity"
import { loadQuote, type QuoteSpec } from "@/lib/markets"
import { quadrantInfo, type Regime } from "@/lib/regime"
import type { Quote } from "@/lib/types"

/** 1 a favor do risco, -1 contra, 0 dividido ou parado. */
export type Vote = 1 | 0 | -1

export type Reason = { layer: "Macro" | "Liquidez" | "Dia"; text: string }

export type Layer = { name: "Macro" | "Liquidez" | "Dia"; vote: Vote | null; label: string; detail: string }

export type Trigger = { text: string; on: boolean | null }

export type Call = "risk-on" | "risk-on fraco" | "neutro" | "risk-off fraco" | "risk-off"

export type Block = { label: string; vote: Vote | null }

/** O ativo que mais se mexeu de um lado, medido pelo próprio limite de ruído. */
export type Mover = { prose: string; change: string }

export type Verdict = {
  call: Call | null
  blocks: Block[]
  topFavor: Mover | null
  topAgainst: Mover | null
  layers: Layer[]
  favor: Reason[]
  against: Reason[]
  flat: string[]
  triggers: Trigger[]
}

type Gauge = { id: string; label: string; prose: string; limit: number; sign: 1 | -1 }

/**
 * Cada bloco vale um voto, porque os ativos dentro dele costumam andar juntos.
 * `limit` é a variação mínima, em %, para contar: abaixo dela é ruído.
 * `sign` diz se a alta é a favor (1) ou contra (-1) o risco.
 */
const BLOCKS: { label: string; gauges: Gauge[] }[] = [
  {
    label: "Bolsa dos EUA",
    gauges: [
      { id: "es", label: "S&P futuro", prose: "o S&P futuro", limit: 0.25, sign: 1 },
      { id: "nq", label: "Nasdaq futuro", prose: "o Nasdaq futuro", limit: 0.4, sign: 1 },
      { id: "vix", label: "VIX", prose: "o VIX", limit: 3, sign: -1 },
    ],
  },
  {
    label: "Outras bolsas",
    gauges: [
      { id: "stoxx", label: "Europa", prose: "a bolsa europeia", limit: 0.4, sign: 1 },
      { id: "nikkei", label: "Japão", prose: "a bolsa japonesa", limit: 0.5, sign: 1 },
      { id: "hsi", label: "Hong Kong", prose: "a bolsa de Hong Kong", limit: 0.6, sign: 1 },
    ],
  },
  {
    label: "Commodities",
    gauges: [
      { id: "brent", label: "Brent", prose: "o Brent", limit: 0.8, sign: 1 },
      { id: "cobre", label: "Cobre", prose: "o cobre", limit: 0.6, sign: 1 },
    ],
  },
  {
    label: "Proteção",
    gauges: [
      { id: "ouro", label: "Ouro", prose: "o ouro", limit: 0.5, sign: -1 },
      { id: "dxy", label: "DXY", prose: "o DXY", limit: 0.25, sign: -1 },
      // Iene e franco vêm como dólar por moeda: dólar caindo é a moeda de proteção subindo.
      { id: "iene", label: "Dólar contra o iene", prose: "o dólar contra o iene", limit: 0.4, sign: 1 },
      { id: "franco", label: "Dólar contra o franco", prose: "o dólar contra o franco", limit: 0.4, sign: 1 },
    ],
  },
  { label: "Cripto", gauges: [{ id: "btc", label: "Bitcoin", prose: "o bitcoin", limit: 1, sign: 1 }] },
]

const EXTRA: QuoteSpec[] = [
  ["es", "ES=F"],
  ["nq", "NQ=F"],
  ["stoxx", "^STOXX50E"],
  ["nikkei", "^N225"],
  ["hsi", "^HSI"],
  ["cobre", "HG=F"],
  ["iene", "JPY=X"],
  ["franco", "CHF=X"],
].map(([id, symbol]) => ({ id, symbol, label: id, prose: "", digits: 2, prefix: "", suffix: "" }))

/** Mínimo de blocos com preço de hoje para dar uma leitura do dia. */
const MIN_BLOCKS = 3

const CALL: Record<string, Call> = {
  "3": "risk-on", "2": "risk-on", "1": "risk-on fraco", "0": "neutro", "-1": "risk-off fraco", "-2": "risk-off", "-3": "risk-off",
}

const SIDE: Record<string, string> = { "1": "A favor", "0": "Dividido", "-1": "Contra" }

function signed(value: number): string {
  return `${value < 0 ? "−" : "+"}${formatNumber(Math.abs(value), 2)}%`
}

export function buildVerdict(input: { quotes: Quote[]; extra: Quote[]; regime: Regime; liquidity: Liquidity; now: Date }): Verdict {
  const { regime, liquidity, now } = input
  const favor: Reason[] = []
  const against: Reason[] = []
  const flat: string[] = []

  // 1. Macro: o quadrante decide.
  const info = quadrantInfo(regime.quadrant)
  const macro: Vote | null = info ? (info.growthUp ? 1 : -1) : null
  const share = (axis: "growth" | "inflation", up: boolean) => {
    const votes = regime.markers.filter((marker) => marker.axis === axis)
    return `${votes.filter((marker) => marker.up === up).length} de ${votes.length} marcadores`
  }
  if (regime.growthUp != null) {
    const text = `Crescimento dos EUA ${regime.growthUp ? "acelerando" : "desacelerando"} (${share("growth", regime.growthUp)})`
    ;(regime.growthUp ? favor : against).push({ layer: "Macro", text })
  }
  if (regime.inflationUp != null) {
    const text = `Inflação dos EUA ${regime.inflationUp ? "acelerando" : "desacelerando"} (${share("inflation", regime.inflationUp)})`
    ;(regime.inflationUp ? against : favor).push({ layer: "Macro", text })
  }

  // 2. Liquidez: o vento de DXY e MOVE decide; os demais entram como motivo.
  const wind: Vote | null = liquidity.wind == null ? null : liquidity.wind === "favor" ? 1 : liquidity.wind === "contra" ? -1 : 0
  for (const gauge of liquidity.gauges) {
    if (gauge.lean === 0) continue
    ;(gauge.lean === 1 ? favor : against).push({ layer: "Liquidez", text: `${gauge.label} ${gauge.reading}` })
  }

  // 3. Dia: só entra o que negociou hoje, para não misturar com o fechamento de ontem.
  const today = dayKey(now)
  const live = new Map(
    [...input.quotes, ...input.extra]
      .filter((quote) => quote.marketTime != null && dayKey(new Date(quote.marketTime)) === today)
      .map((quote) => [quote.id, quote]),
  )
  const top: Record<"1" | "-1", (Mover & { force: number }) | null> = { "1": null, "-1": null }
  const blocks = BLOCKS.map(({ label, gauges }): Block => {
    const items = gauges.flatMap((gauge) => {
      const quote = live.get(gauge.id)
      if (!quote) return []
      const force = Math.abs(quote.changePct) / gauge.limit
      const vote: Vote = force < 1 ? 0 : quote.changePct * gauge.sign > 0 ? 1 : -1
      const change = signed(quote.changePct)
      return [{ vote, force, prose: gauge.prose, change, text: `${gauge.label} ${change}${gauge.id === "vix" ? `, em ${formatNumber(quote.price, 1)}` : ""}` }]
    })
    if (items.length === 0) return { label, vote: null }
    const vote = Math.sign(items.reduce((sum, item) => sum + item.vote, 0)) as Vote
    if (vote === 0) {
      flat.push(`${label} (${items.map((item) => item.text).join("; ")})`)
      return { label, vote }
    }
    const same = items.filter((item) => item.vote === vote)
    ;(vote === 1 ? favor : against).push({ layer: "Dia", text: `${label}: ${same.map((item) => item.text).join("; ")}` })
    const side = vote === 1 ? "1" : "-1"
    for (const item of same) {
      if (!top[side] || item.force > top[side].force) top[side] = { prose: `${item.change.startsWith("−") ? "a queda" : "a alta"} d${item.prose}`, change: item.change, force: item.force }
    }
    return { label, vote }
  })
  const up = blocks.filter((block) => block.vote === 1).length
  const down = blocks.filter((block) => block.vote === -1).length
  const count = blocks.filter((block) => block.vote != null).length
  const day: Vote | null = count < MIN_BLOCKS ? null : up - down >= 2 ? 1 : up - down <= -2 ? -1 : 0

  // Gatilhos: qualquer um ligado leva o dia para risk-off, seja qual for a soma.
  const change = (id: string) => live.get(id)?.changePct
  const all = (values: (number | undefined)[], test: (v: number[]) => boolean) =>
    values.some((value) => value == null) ? null : test(values as number[])
  const vix = live.get("vix")?.price
  const triggers: Trigger[] = [
    { text: "VIX acima de 20", on: vix == null ? null : vix > 20 },
    {
      text: "S&P futuro caindo mais de 1%, com DXY e ouro subindo",
      on: all([change("es"), change("dxy"), change("ouro")], ([es, dxy, gold]) => es < -1 && dxy > 0 && gold > 0),
    },
    {
      text: "S&P futuro, bitcoin e Brent caindo juntos, além do ruído",
      on: all([change("es"), change("btc"), change("brent")], ([es, btc, oil]) => es <= -0.25 && btc <= -1 && oil <= -0.8),
    },
  ]
  const fired = triggers.filter((trigger) => trigger.on)

  const layers: Layer[] = [
    { name: "Macro", vote: macro, label: macro == null ? "Sem leitura" : SIDE[macro], detail: info ? `${info.code}, ${info.title}` : "Faltam marcadores" },
    { name: "Liquidez", vote: wind, label: wind == null ? "Sem leitura" : SIDE[wind], detail: wind == null ? "Falta DXY ou MOVE" : wind === 0 ? "DXY e MOVE divergem" : "DXY e MOVE concordam" },
    { name: "Dia", vote: day, label: day == null ? "Sem leitura" : SIDE[day], detail: day == null ? "Poucos mercados abertos" : `${up} a favor, ${down} contra, ${count - up - down} sem lado` },
  ]

  const votes = layers.flatMap((layer) => (layer.vote == null ? [] : [layer.vote as number]))
  const call: Call | null = fired.length > 0 ? "risk-off" : votes.length < 2 ? null : CALL[String(votes.reduce((a, b) => a + b, 0))]

  const strip = (mover: Mover | null): Mover | null => mover && { prose: mover.prose, change: mover.change }
  return { call, blocks, topFavor: strip(top["1"]), topAgainst: strip(top["-1"]), layers, favor, against, flat, triggers }
}

export async function loadPulse(): Promise<Quote[]> {
  const loaded = await Promise.all(EXTRA.map((spec) => loadQuote(spec).catch(() => null)))
  return loaded.filter((quote): quote is Quote => quote != null)
}
