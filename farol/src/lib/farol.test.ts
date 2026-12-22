import { describe, expect, it } from "vitest"
import { writeBrazil, writeThesis } from "@/lib/briefing"
import { buildAgenda } from "@/lib/calendar"
import { focusDetail } from "@/lib/macro"
import { parseQuote } from "@/lib/markets"
import { addEntry, compare, score, toEntry, type Entry } from "@/lib/history"
import { assignDesk, pick, whyItMatters } from "@/lib/news"
import { parseFred, type Point } from "@/lib/fred"
import { buildLiquidity, type Liquidity } from "@/lib/liquidity"
import { nextEvents, scenarioFor } from "@/lib/scenarios"
import { buildVerdict } from "@/lib/verdict"
import { buildRegime, QUADRANTS, type Regime } from "@/lib/regime"
import type { Facts, Quote, Story } from "@/lib/types"

const NOW = new Date("2026-12-21T17:00:00-03:00")
const sec = (iso: string) => Date.parse(iso) / 1000
const spec = { id: "spx", symbol: "^GSPC", label: "S&P 500", prose: "", digits: 0, prefix: "", suffix: "" }
const chart = (days: string[], close: (number | null)[], price: number, time: string) => ({
  chart: {
    result: [
      {
        meta: { regularMarketPrice: price, regularMarketTime: sec(time), gmtoffset: -18000 },
        timestamp: days.map((day) => sec(`${day}T14:30:00Z`)),
        indicators: { quote: [{ close }] },
      },
    ],
  },
})
const quote = (id: string, price: number, spark: number[]): Quote => ({
  id, label: id, prose: "", price, previous: price, changePct: 0, changeText: "0,00%",
  marketTime: NOW.toISOString(), digits: 2, prefix: "", suffix: "", spark,
})
const facts = { ipca12: null, focusPibNext: null, focusIpcaYear: null, selic: null, year: 2026, nextYear: 2027 } as Facts
const story = (title: string, source: string): Story => ({
  id: title, title, href: `https://x.test/${title}`, source, excerpt: "", publishedAt: NOW.toISOString(), desk: "macro", why: "x",
})

describe("cotações", () => {
  const days = ["2026-12-17", "2026-12-18", "2026-12-21"]
  it("compara com o fechamento anterior", () => {
    expect(parseQuote(spec, chart(days, [90, 100, 102], 102, "2026-12-21T20:00:00Z"))?.changePct).toBeCloseTo(2)
  })
  it("não pula um pregão quando a barra de hoje vem vazia", () => {
    expect(parseQuote(spec, chart(days, [90, 100, null], 102, "2026-12-21T20:00:00Z"))?.changePct).toBeCloseTo(2)
  })
  it("usa a variação oficial nos futuros à noite, quando falta o ajuste do dia", () => {
    // Resposta real do Yahoo para BZ=F em 21/12/2026, 20h: sem a barra do pregão de 21/12.
    const payload = chart(["2026-12-17", "2026-12-18", "2026-12-21"], [89.66, 90.02, 88.71], 88.71, "2026-12-21T23:11:51Z")
    Object.assign(payload.chart.result[0].meta, { fulldayChange: 0.12 })
    expect(parseQuote({ ...spec, symbol: "BZ=F" }, payload)?.changePct).toBeCloseTo(0.135, 2)
  })
  it("no câmbio compara com o fechamento do dia anterior", () => {
    const payload = chart(["2026-12-18", "2026-12-21"], [5.6638, 5.6419], 5.6419, "2026-12-21T22:30:03Z")
    Object.assign(payload.chart.result[0].meta, { gmtoffset: 0, fulldayChange: -0.0363 })
    expect(parseQuote({ ...spec, symbol: "BRL=X" }, payload)?.changePct).toBeCloseTo(-0.387, 2)
  })
  it("mostra juro em pontos-base", () => {
    const us10 = parseQuote({ ...spec, id: "us10" }, chart(days, [4.1, 4.1, 4.15], 4.15, "2026-12-21T20:00:00Z"))
    expect(us10?.changeText).toBe("+5 pb")
  })
  it("omite a cotação sem fechamento anterior", () => {
    expect(parseQuote(spec, chart(["2026-12-21"], [102], 102, "2026-12-21T20:00:00Z"))).toBeNull()
  })
})

const noRegime = buildRegime({})
const noLiquidity = buildLiquidity([], {})
const noVerdict = buildVerdict({ quotes: [], extra: [], regime: noRegime, liquidity: noLiquidity, now: NOW })

describe("regime", () => {
  // Níveis mensais: cada série cresce no ritmo dado até junho e muda de ritmo depois.
  const path = (before: number, after: number): Point[] => {
    let level = 100
    return Array.from({ length: 36 }, (_, i) => {
      const month = new Date(Date.UTC(2024, i, 1)).toISOString().slice(0, 10)
      level *= 1 + (i < 30 ? before : after) / 1200
      return { day: month, value: level }
    })
  }
  const flat = (first: number, last: number): Point[] =>
    path(0, 0).map((point, i) => ({ ...point, value: i < 32 ? first : last }))
  const build = (inflationUp: boolean, growthUp: boolean) =>
    buildRegime({
      CPIAUCNS: inflationUp ? path(2, 6) : path(6, 2),
      CPILFENS: inflationUp ? path(2, 6) : path(6, 2),
      T10YIE: inflationUp ? flat(2, 3) : flat(3, 2),
      INDPRO: growthUp ? path(1, 4) : path(4, 1),
      PAYEMS: growthUp ? path(1, 4) : path(4, 1),
      ICSA: growthUp ? flat(250_000, 200_000) : flat(200_000, 250_000),
    })
  it("chega aos quatro quadrantes do guia", () => {
    expect(build(false, true).quadrant).toBe("q1")
    expect(build(true, true).quadrant).toBe("q2")
    expect(build(true, false).quadrant).toBe("q3")
    expect(build(false, false).quadrant).toBe("q4")
  })
  it("menos pedidos de seguro-desemprego conta como crescimento", () => {
    expect(build(true, true).markers.find((marker) => marker.id === "ICSA")).toMatchObject({ up: true, now: "200 mil" })
  })
  it("sem maioria, não inventa quadrante", () => {
    const regime = buildRegime({ CPIAUCNS: path(2, 6), CPILFENS: path(6, 2), INDPRO: path(1, 4), PAYEMS: path(1, 4) })
    expect(regime.inflationUp).toBeNull()
    expect(regime.quadrant).toBeNull()
    expect(regime.missing).toEqual(["Inflação implícita", "Pedidos de seguro-desemprego"])
  })
  it("tetos somam 100% em todos os quadrantes", () => {
    for (const { caps } of QUADRANTS) expect(caps.spx + caps.ouro + caps.btc + caps.caixa).toBe(100)
  })
  it("ignora linhas vazias do FRED", () => {
    expect(parseFred("observation_date,SOFR\n2026-12-17,4.17\n2026-12-18,\n2026-12-21,.\n")).toEqual([{ day: "2026-12-17", value: 4.17 }])
  })
})

describe("liquidez", () => {
  const moving = (id: string, first: number, price: number) => quote(id, price, [first, ...Array(20).fill(first), price])
  it("vento exige DXY e MOVE do mesmo lado", () => {
    expect(buildLiquidity([moving("dxy", 100, 98), moving("move", 100, 80)], {}).wind).toBe("favor")
    expect(buildLiquidity([moving("dxy", 100, 103), moving("move", 100, 130)], {}).wind).toBe("contra")
    expect(buildLiquidity([moving("dxy", 103.9, 106.29), moving("move", 98, 87)], {}).wind).toBe("misto")
    expect(noLiquidity.wind).toBeNull()
  })
  it("lê TGA, SOFR e SRF", () => {
    const point = (day: string, value: number) => ({ day, value })
    const { gauges } = buildLiquidity([], {
      WDTGAL: [900_000, 910_000, 940_000, 820_000, 800_000].map((value, i) => point(`2026-12-0${i + 1}`, value)),
      SOFR: [point("2026-12-17", 4.17), point("2026-12-18", 4.21)],
      EFFR: [point("2026-12-17", 4.14), point("2026-12-18", 4.14)],
      RPONTTLD: [point("2026-12-21", 0.002)],
    })
    expect(gauges.map((gauge) => [gauge.id, gauge.lean])).toEqual([["tga", 1], ["sofr", -1], ["srf", 0]])
    expect(gauges[1].value).toBe("7 pb")
  })
})

describe("Brasil", () => {
  it("diz que foi no último pregão quando o mercado está fechado", () => {
    const old = { ...quote("ibov", 167388, []), changePct: 1.41, marketTime: "2026-12-18T21:00:00Z" }
    expect(writeBrazil([old], facts, NOW)[0]).toBe("O Ibovespa subiu 1,41% no último pregão, aos 167.388 pontos.")
  })
})

describe("Focus", () => {
  it("compara com uma semana antes", () => {
    const row = (Data: string, Mediana: number) => ({ Indicador: "IPCA", Data, DataReferencia: "2026", Mediana })
    expect(focusDetail([row("2026-12-18", 4.4), row("2026-12-17", 4.4), row("2026-12-11", 4.5)], 2, "%")).toContain("há uma semana, 4,50%")
  })
})

describe("manchetes", () => {
  it("separa Irã de irá e Vale de vale", () => {
    expect(assignDesk("Governo irá anunciar pacote na quinta", null)).toBeNull()
    expect(assignDesk("Irã anuncia novo acordo", null)).toBe("geo")
    expect(assignDesk("Saiba se vale a pena trocar de carro", null)).toBeNull()
    expect(assignDesk("Vale a pena trocar de carro?", null)).toBeNull()
    expect(assignDesk("Lucro da Vale cresce no trimestre", null)).toBe("markets")
  })
  it("trata preço como mercado e acidente em mina como fora de pauta", () => {
    expect(assignDesk("Petróleo fecha em alta, com mercado dividido entre excesso de oferta e tensões no Oriente Médio", null)).toBe("markets")
    expect(assignDesk("Sudan gold mine collapse kills at least 30 people", null)).toBeNull()
    expect(assignDesk("Papa cobra ação firme do Vaticano contra abusos", null)).toBeNull()
  })
  it("escolhe três, com fontes diferentes primeiro", () => {
    const chosen = pick([story("selic cai hoje", "g1"), story("ipca sobe muito", "g1"), story("pib avança pouco", "g1"), story("copom decide amanhã", "InfoMoney")])
    expect(chosen).toHaveLength(3)
    expect(chosen.some((item) => item.source === "InfoMoney")).toBe(true)
  })
  it("explica por que importa e descarta o que não tem consequência", () => {
    expect(whyItMatters("Petróleo fecha em alta")).toContain("Petrobras")
    expect(whyItMatters("Minidólar (WDOF27): pressão vendedora mantém potencial para novas baixas")).toBeNull()
    expect(whyItMatters("Como dívida recorde do México se compara à do Brasil")).toBeNull()
  })
})

describe("calendário", () => {
  it("inclui o Brasil mesmo sem a fonte internacional", () => {
    expect(buildAgenda([], NOW).map((item) => item.title)).toEqual(["IPCA-15"])
  })
  it("traz Copom e a exceção da ata de outubro", () => {
    expect(buildAgenda([], new Date("2027-01-26T12:00:00-03:00"))[0]).toMatchObject({ dayLabel: "Amanhã", timeLabel: "18h30" })
    expect(buildAgenda([], new Date("2027-11-03T07:00:00-03:00"))[0]).toMatchObject({ title: "Ata do Copom", dayLabel: "Hoje" })
  })
  it("só diz divulgado quando há número", () => {
    const row = { title: "CPI m/m", country: "USD", date: "2026-12-21T08:30:00-05:00", impact: "High" }
    expect(buildAgenda([row], NOW)[0].timeLabel).toContain("já passou")
    expect(buildAgenda([{ ...row, actual: "0.3%" }], NOW)[0].timeLabel).toContain("divulgado")
  })
})

describe("veredito do dia", () => {
  const q1: Regime = { markers: [], missing: [], inflationUp: false, growthUp: true, quadrant: "q1" }
  const q4: Regime = { ...q1, growthUp: false, quadrant: "q4" }
  const wind = (value: Liquidity["wind"]): Liquidity => ({ gauges: [], missing: [], wind: value })
  const move = (id: string, changePct: number, price = 100): Quote => ({ ...quote(id, price, []), changePct })
  // Leitura real de 22/12/2026, 6h54.
  const morning = [
    move("es", -0.28), move("nq", -1), move("stoxx", 0.57), move("btc", 0.18), move("brent", 0.97), move("cobre", -0.58),
    move("nikkei", -0.69), move("hsi", 0.07), move("vix", 3.59, 17.61), move("dxy", -0.08), move("ouro", -0.78), move("iene", -0.08), move("franco", 0.02),
  ]
  const call = (extra: Quote[], regime: Regime, value: Liquidity["wind"]) =>
    buildVerdict({ quotes: [], extra, regime, liquidity: wind(value), now: NOW })
  const change = (id: string, changePct: number, price?: number) =>
    morning.map((item) => (item.id === id ? move(id, changePct, price) : item))

  it("classifica 22/12/2026 como risk-on fraco, com o dia dividido", () => {
    const verdict = call(morning, q1, "misto")
    expect(verdict.call).toBe("risk-on fraco")
    expect(verdict.layers[2]).toMatchObject({ vote: 0, detail: "2 a favor, 1 contra, 2 sem lado" })
  })
  it("soma as camadas nos dois sentidos", () => {
    expect(call(morning, q1, "favor").call).toBe("risk-on")
    expect(call(morning, q1, "contra").call).toBe("neutro")
    expect(call(morning, q4, "misto").call).toBe("risk-off fraco")
    expect(call(morning, q4, "contra").call).toBe("risk-off")
  })
  it("um gatilho basta para risk-off", () => {
    expect(call(change("vix", 20, 21), q1, "favor").call).toBe("risk-off")
  })
  it("ignora o que não negociou hoje", () => {
    const old = morning.map((item) => ({ ...item, marketTime: "2026-12-18T21:00:00Z" }))
    const verdict = call(old, q1, "favor")
    expect(verdict.layers[2].vote).toBeNull()
    expect(verdict.triggers.every((trigger) => trigger.on == null)).toBe(true)
    expect(verdict.call).toBe("risk-on")
  })
  it("sem dados, não classifica", () => {
    expect(noVerdict.call).toBeNull()
  })
  it("queda só da bolsa americana vale um voto, não três", () => {
    const only = morning.map((item) => (["es", "nq"].includes(item.id) ? move(item.id, -2) : item.id === "vix" ? move("vix", 9, 19) : { ...item, changePct: 0 }))
    expect(call(only, q1, "misto").layers[2].vote).toBe(0)
  })
  it("escreve a tese em três frases", () => {
    const agenda = buildAgenda(
      [{ title: "Core PCE Price Index m/m", country: "USD", date: "2026-12-22T08:30:00-05:00", impact: "High", forecast: "0.2%" }],
      NOW,
    )
    expect(writeThesis(call(morning, q1, "misto"), agenda, NOW)).toEqual([
      "Risk-on fraco: o cenário dos EUA ajuda o risco, mas os mercados estão sem direção hoje.",
      "Contra, o que mais pesa é a queda do Nasdaq futuro (−1,00%); a favor, a queda do ouro (−0,78%).",
      "O próximo teste é amanhã: Núcleo do PCE às 10h30.",
    ])
    expect(scenarioFor(nextEvents(agenda, NOW)[0], q1)?.above).toBe(
      "Acima de 0,2%: juros e dólar tendem a subir, ruim para o risco. Contraria a leitura de inflação desacelerando.",
    )
  })

  const at = (iso: string) => new Date(`${iso}-03:00`)
  it("guarda só a primeira leitura do dia útil, a partir das 5h", () => {
    const verdict = call(morning, q1, "misto")
    expect(toEntry(verdict, at("2026-12-22T04:59:00"))).toBeNull()
    expect(toEntry(verdict, at("2026-12-26T07:00:00"))).toBeNull()
    const first = toEntry(verdict, at("2026-12-22T07:00:00"))
    const entries = addEntry([], first)
    expect(entries).toHaveLength(1)
    expect(addEntry(entries, toEntry(verdict, at("2026-12-22T09:00:00")))).toBe(entries)
  })
  it("compara com o dia anterior", () => {
    const entry = toEntry(call(morning, q1, "favor"), at("2026-12-21T07:00:00")) as Entry
    expect(compare([entry], call(morning, q1, "misto"), at("2026-12-22T07:00:00"))).toEqual({
      since: "2026-12-21", before: "risk-on", lines: ["Liquidez: de a favor para sem lado"],
    })
    expect(compare([], call(morning, q1, "misto"), NOW)).toBeNull()
  })
  it("placar conta só leitura da manhã, com fechamento e sem neutro", () => {
    const base = toEntry(call(morning, q1, "misto"), at("2026-12-21T07:00:00")) as Entry
    const bars = [100, 101, 100, 99, 102].map((close, i) => ({ day: `2026-12-${14 + i}`, close }))
    const entries: Entry[] = [
      { ...base, day: "2026-12-15" },
      { ...base, day: "2026-12-16", call: "risk-off" },
      { ...base, day: "2026-12-17", call: "neutro" },
      { ...base, day: "2026-12-18", time: "11h00" },
      { ...base, day: "2026-12-22" },
    ]
    const result = score(entries, { spx: bars, ibov: [] }, at("2026-12-22T12:00:00"))
    expect(result).toMatchObject({ judged: 2, hits: 2, upDays: 1, neutral: 1 })
    expect(result.rows[0]).toMatchObject({ day: "2026-12-22", spx: null, hit: null })
  })
})
