import { writeBrazil, writeThesis } from "@/lib/briefing"
import { loadAgenda } from "@/lib/calendar"
import { yearInFortaleza } from "@/lib/format"
import { loadMacro } from "@/lib/macro"
import { loadQuotes, missingQuotes } from "@/lib/markets"
import { loadDesks } from "@/lib/news"
import { track } from "@/lib/history"
import { loadLiquidity } from "@/lib/liquidity"
import { loadRegime } from "@/lib/regime"
import { nextEvents, scenarioFor } from "@/lib/scenarios"
import { buildVerdict, loadPulse } from "@/lib/verdict"
import type { Desk, Edition, Facts, Story } from "@/lib/types"

const EMPTY_DESKS: Record<Desk, Story[]> = { macro: [], geo: [], markets: [] }

function emptyFacts(now: Date): Facts {
  const year = yearInFortaleza(now)
  return {
    selic: null,
    cdiAnnual: null,
    ipcaMonth: null,
    ipcaMonthLabel: null,
    ipca12: null,
    ptax: null,
    ptaxLabel: null,
    focusDate: null,
    focusIpcaYear: null,
    focusIpca12m: null,
    focusPibYear: null,
    focusPibNext: null,
    focusSelicNext: null,
    focusFxYear: null,
    year,
    nextYear: year + 1,
  }
}

// Cache em memoria por alguns minutos (o "use cache" do Next nao convive com
// a exportacao estatica do site publico). O botao Atualizar limpa via action.
let cachedEdition: { at: number; promise: Promise<Edition> } | null = null

export function clearEditionCache(): void {
  cachedEdition = null
}

export function getEdition(): Promise<Edition> {
  if (cachedEdition && Date.now() - cachedEdition.at < 5 * 60_000) return cachedEdition.promise
  const promise = buildEdition()
  cachedEdition = { at: Date.now(), promise }
  promise.catch(() => {
    if (cachedEdition?.promise === promise) cachedEdition = null
  })
  return promise
}

async function buildEdition(): Promise<Edition> {

  const now = new Date()
  const [quotes, macro, desks, agenda, regime, pulse] = await Promise.all([
    loadQuotes().catch(() => []),
    loadMacro(now).catch(() => null),
    loadDesks(now).catch(() => EMPTY_DESKS),
    loadAgenda(now),
    loadRegime(yearInFortaleza(now)),
    loadPulse(),
  ])

  const facts = macro?.facts ?? emptyFacts(now)
  const stats = macro?.stats ?? []
  const resolvedDesks = desks
  const resolvedAgenda = agenda.items
  const liquidity = await loadLiquidity(quotes, yearInFortaleza(now))
  const verdict = buildVerdict({ quotes, extra: pulse, regime, liquidity, now })
  const warnings: string[] = []
  if (quotes.length === 0) warnings.push("cotações")
  else warnings.push(...missingQuotes(quotes).map((label) => `cotação de ${label}`))
  if (!macro || macro.failed || stats.length === 0) warnings.push("Banco Central e Focus")
  if (resolvedDesks.macro.length + resolvedDesks.geo.length + resolvedDesks.markets.length === 0) {
    warnings.push("manchetes")
  }
  warnings.push(...regime.missing, ...liquidity.missing)
  const tracked = await track(verdict, now).catch((error: unknown) => {
    console.error("Histórico do Farol:", error)
    return null
  })
  if (!tracked) warnings.push("histórico do placar")
  if (agenda.failed) warnings.push("calendário internacional")

  const events = nextEvents(resolvedAgenda, now)

  return {
    generatedAt: now.toISOString(),
    quotes,
    stats,
    facts,
    desks: resolvedDesks,
    agenda: resolvedAgenda,
    verdict,
    regime,
    liquidity,
    thesis: writeThesis(verdict, resolvedAgenda, now),
    brazil: writeBrazil(quotes, facts, now),
    events,
    scenarios: events.flatMap((item) => scenarioFor(item, regime) ?? []),
    change: tracked?.change ?? null,
    score: tracked?.score ?? null,
    warnings,
  }
}
