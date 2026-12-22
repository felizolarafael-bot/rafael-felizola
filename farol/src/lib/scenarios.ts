import { dayKey } from "@/lib/format"
import type { Regime } from "@/lib/regime"
import type { AgendaItem } from "@/lib/types"

export type Scenario = { item: AgendaItem; above: string; below: string }

type Kind = "inflation" | "growth" | "jobs" | "slack" | "ipca" | "copom" | "fed"

function kindOf(item: AgendaItem): Kind | null {
  const title = item.source
  if (item.country === "Brasil") {
    if (/^IPCA/.test(title)) return "ipca"
    return /Decisão do Copom/.test(title) ? "copom" : null
  }
  if (item.country !== "Estados Unidos") return null
  if (/Speaks|Press Conference|Minutes/i.test(title)) return null
  if (/CPI|PCE|PPI|Price Index|Earnings/i.test(title)) return "inflation"
  if (/Unemployment|Claims/i.test(title)) return "slack"
  if (/Non-Farm|ADP|Employment Change|JOLTS/i.test(title)) return "jobs"
  if (/Federal Funds Rate/i.test(title)) return "fed"
  if (/GDP|PMI|Retail|Confidence|Sentiment|Orders|Production|Home Sales/i.test(title)) return "growth"
  return null
}

export function scenarioFor(item: AgendaItem, regime: Regime): Scenario | null {
  const kind = kindOf(item)
  if (!kind) return null
  const mark = item.forecast ? item.forecast.replace(".", ",") : "do esperado"
  const above = item.forecast ? `Acima de ${mark}` : "Acima do esperado"
  const below = item.forecast ? `Abaixo de ${mark}` : "Abaixo do esperado"
  /** Diz se o resultado confirma ou contraria a direção que o Farol lê hoje. */
  const against = (reading: boolean | null, up: boolean, name: string) =>
    reading == null ? "" : reading === up ? ` Reforça a leitura de ${name}.` : ` Contraria a leitura de ${name}.`
  const inflation = regime.inflationUp ? "inflação acelerando" : "inflação desacelerando"
  const growth = regime.growthUp ? "crescimento acelerando" : "crescimento desacelerando"

  switch (kind) {
    case "inflation":
      return {
        item,
        above: `${above}: juros e dólar tendem a subir, ruim para o risco.${against(regime.inflationUp, true, inflation)}`,
        below: `${below}: alivia os juros, bom para o risco.${against(regime.inflationUp, false, inflation)}`,
      }
    case "growth":
    case "jobs":
      return {
        item,
        above: `${above}: economia mais forte, mas pode manter os juros altos.${against(regime.growthUp, true, growth)}`,
        below: `${below}: economia mais fraca, com espaço para juros menores.${against(regime.growthUp, false, growth)}`,
      }
    case "slack":
      return {
        item,
        above: `${above}: mercado de trabalho mais fraco.${against(regime.growthUp, false, growth)}`,
        below: `${below}: mercado de trabalho mais firme.${against(regime.growthUp, true, growth)}`,
      }
    case "fed":
      return { item, above: `${above}: aperto maior, ruim para o risco e bom para o dólar.`, below: `${below}: alívio, bom para o risco.` }
    case "ipca":
      return {
        item,
        above: "Acima do esperado: Selic alta por mais tempo; tende a pesar na bolsa e subir os juros futuros.",
        below: "Abaixo do esperado: abre espaço para corte da Selic; tende a ajudar a bolsa.",
      }
    case "copom":
      return {
        item,
        above: "Juro acima do esperado: tende a segurar o dólar e pesar na bolsa.",
        below: "Juro abaixo do esperado: tende a ajudar a bolsa e pressionar o dólar.",
      }
  }
}

/** Próximos eventos de hoje e amanhã; se não houver, os do próximo dia com agenda. */
export function nextEvents(agenda: AgendaItem[], now: Date): AgendaItem[] {
  const ahead = agenda.filter((item) => !item.past)
  const limit = dayKey(new Date(now.getTime() + 86_400_000))
  const near = ahead.filter((item) => dayKey(new Date(item.at)) <= limit)
  if (near.length > 0) return near
  const first = ahead[0]
  return first ? ahead.filter((item) => item.dayLabel === first.dayLabel) : []
}
