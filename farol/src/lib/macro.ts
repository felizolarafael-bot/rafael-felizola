import {
  bcbStamp,
  dayNameFromBcb,
  dayNameFromIso,
  formatNumber,
  monthNameFromBcb,
  shiftDays,
  signedPct,
  yearInFortaleza,
} from "@/lib/format"
import { getJson } from "@/lib/http"
import type { Facts, Stat } from "@/lib/types"

type BcbRow = { data: string; valor: string }
type FocusRow = {
  Indicador: string
  Data: string
  DataReferencia: string
  Mediana: number
}

const EMPTY = (year: number): Facts => ({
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
})

function bcbTime(stamp: string): number {
  const [day, month, year] = stamp.split("/").map(Number)
  return Date.UTC(year, month - 1, day)
}

function sortRows(rows: BcbRow[]): BcbRow[] {
  return [...rows].sort((a, b) => bcbTime(a.data) - bcbTime(b.data))
}

function asNumber(value: string | undefined): number | null {
  if (!value) return null
  const parsed = Number(value.replace(",", "."))
  return Number.isFinite(parsed) ? parsed : null
}

async function loadSeries(code: number, start: string, end: string): Promise<BcbRow[]> {
  const params = new URLSearchParams({
    formato: "json",
    dataInicial: start,
    dataFinal: end,
  })
  const payload = await getJson<unknown>(
    `https://api.bcb.gov.br/dados/serie/bcdata.sgs.${code}/dados?${params}`,
  )
  if (!Array.isArray(payload)) return []
  return sortRows(
    payload.filter(
      (row): row is BcbRow =>
        typeof row === "object" &&
        row != null &&
        "data" in row &&
        "valor" in row &&
        typeof row.data === "string" &&
        typeof row.valor === "string",
    ),
  )
}

function focusUrl(entity: string, filter: string): string {
  return `https://olinda.bcb.gov.br/olinda/servico/Expectativas/versao/v1/odata/${entity}?$top=10&$orderby=Data%20desc&$format=json&$filter=${encodeURIComponent(filter)}`
}

async function loadFocus(indicador: string, referencia: string): Promise<FocusRow[]> {
  const payload = await getJson<{ value?: FocusRow[] }>(
    focusUrl(
      "ExpectativasMercadoAnuais",
      `Indicador eq '${indicador}' and DataReferencia eq '${referencia}' and baseCalculo eq 0`,
    ),
  )
  return payload.value ?? []
}

async function loadFocusInflation(): Promise<FocusRow[]> {
  const payload = await getJson<{ value?: FocusRow[] }>(
    focusUrl(
      "ExpectativasMercadoInflacao12Meses",
      "Indicador eq 'IPCA' and Suavizada eq 'S' and baseCalculo eq 0",
    ),
  )
  return payload.value ?? []
}

export function focusDetail(rows: FocusRow[], digits: number, suffix: string): string {
  const latest = rows[0]
  if (!latest) return ""
  const when = `pesquisa de ${dayNameFromIso(latest.Data)}`
  const weekBefore = Date.parse(latest.Data) - 7 * 86_400_000
  const previous = rows.find((row) => Date.parse(row.Data) <= weekBefore)
  if (!previous) return when
  if (formatNumber(previous.Mediana, digits) === formatNumber(latest.Mediana, digits)) return `${when}; estável na semana`
  return `${when}; há uma semana, ${formatNumber(previous.Mediana, digits)}${suffix}`
}

function pct(value: number, digits = 2): string {
  return `${formatNumber(value, digits)}%`
}

export async function loadMacro(now: Date): Promise<{ stats: Stat[]; facts: Facts; failed: boolean }> {
  const year = yearInFortaleza(now)
  const facts = EMPTY(year)
  const end = bcbStamp(now)
  const dailyStart = bcbStamp(shiftDays(now, -25))
  const monthlyStart = bcbStamp(shiftDays(now, -280))

  const [selic, cdi, ipca, ipca12, ptax, unemployment, ibc, focusIpca, focusIpcaNext, focusPib, focusPibNext, focusSelic, focusFx, focus12] =
    await Promise.all([
      loadSeries(432, dailyStart, end).catch(() => null),
      loadSeries(12, dailyStart, end).catch(() => null),
      loadSeries(433, monthlyStart, end).catch(() => null),
      loadSeries(13522, monthlyStart, end).catch(() => null),
      loadSeries(1, dailyStart, end).catch(() => null),
      loadSeries(24369, monthlyStart, end).catch(() => null),
      loadSeries(24364, monthlyStart, end).catch(() => null),
      loadFocus("IPCA", String(year)).catch(() => null),
      loadFocus("IPCA", String(year + 1)).catch(() => null),
      loadFocus("PIB Total", String(year)).catch(() => null),
      loadFocus("PIB Total", String(year + 1)).catch(() => null),
      loadFocus("Selic", String(year + 1)).catch(() => null),
      loadFocus("Câmbio", String(year)).catch(() => null),
      loadFocusInflation().catch(() => null),
    ])

  const seriesFailed = [selic, cdi, ipca, ipca12, ptax, unemployment, ibc].every((rows) => rows == null)
  const focusFailed = [focusIpca, focusIpcaNext, focusPib, focusPibNext, focusSelic, focusFx, focus12].every(
    (rows) => rows == null,
  )

  const stats: Stat[] = []

  const selicRow = selic?.at(-1)
  const selicValue = asNumber(selicRow?.valor)
  if (selicValue != null && selicRow) {
    facts.selic = selicValue
    stats.push({
      id: "selic",
      group: "Juros",
      label: "Selic meta",
      value: pct(selicValue),
      detail: `vigente em ${dayNameFromBcb(selicRow.data)}`,
    })
  }

  const cdiRow = cdi?.at(-1)
  const cdiDaily = asNumber(cdiRow?.valor)
  if (cdiDaily != null && cdiRow) {
    const annual = (Math.pow(1 + cdiDaily / 100, 252) - 1) * 100
    facts.cdiAnnual = annual
    stats.push({
      id: "cdi",
      group: "Juros",
      label: "CDI",
      value: pct(annual),
      detail: `dia ${dayNameFromBcb(cdiRow.data)}, anualizado em 252 dias úteis`,
    })
  }

  const ipcaRow = ipca?.at(-1)
  const ipcaValue = asNumber(ipcaRow?.valor)
  if (ipcaValue != null && ipcaRow) {
    facts.ipcaMonth = ipcaValue
    facts.ipcaMonthLabel = monthNameFromBcb(ipcaRow.data)
    stats.push({
      id: "ipca-mes",
      group: "Inflação",
      label: "IPCA no mês",
      value: pct(ipcaValue),
      detail: facts.ipcaMonthLabel,
    })
  }

  const ipca12Row = ipca12?.at(-1)
  const ipca12Value = asNumber(ipca12Row?.valor)
  if (ipca12Value != null && ipca12Row) {
    facts.ipca12 = ipca12Value
    stats.push({
      id: "ipca-12",
      group: "Inflação",
      label: "IPCA em 12 meses",
      value: pct(ipca12Value),
      detail: `até ${monthNameFromBcb(ipca12Row.data)}`,
    })
  }

  const jobRow = unemployment?.at(-1)
  const jobValue = asNumber(jobRow?.valor)
  if (jobValue != null && jobRow) {
    stats.push({
      id: "desemprego",
      group: "Atividade",
      label: "Desocupação",
      value: pct(jobValue, 1),
      detail: `PNAD Contínua, ${monthNameFromBcb(jobRow.data)}`,
    })
  }

  const ibcRows = ibc ?? []
  const ibcLast = asNumber(ibcRows.at(-1)?.valor)
  const ibcPrev = asNumber(ibcRows.at(-2)?.valor)
  if (ibcLast != null && ibcPrev != null && ibcPrev !== 0 && ibcRows.at(-1)) {
    const mom = ((ibcLast - ibcPrev) / ibcPrev) * 100
    stats.push({
      id: "ibc",
      group: "Atividade",
      label: "IBC-Br",
      value: signedPct(mom),
      detail: `variação mensal do índice, ${monthNameFromBcb(ibcRows.at(-1)!.data)}`,
    })
  }

  const ptaxLast = ptax?.at(-1)
  const ptaxPrev = ptax?.at(-2)
  const ptaxValue = asNumber(ptaxLast?.valor)
  const ptaxPrevValue = asNumber(ptaxPrev?.valor)
  if (ptaxValue != null && ptaxLast) {
    facts.ptax = ptaxValue
    facts.ptaxLabel = dayNameFromBcb(ptaxLast.data)
    const change =
      ptaxPrevValue != null && ptaxPrevValue !== 0
        ? ((ptaxValue - ptaxPrevValue) / ptaxPrevValue) * 100
        : null
    stats.push({
      id: "ptax",
      group: "Câmbio",
      label: "PTAX venda",
      value: `R$ ${formatNumber(ptaxValue, 4)}`,
      detail:
        change == null
          ? facts.ptaxLabel
          : `${facts.ptaxLabel}, ${signedPct(change)} no dia`,
    })
  }

  const focusDates = [focusIpca, focusPib, focusSelic, focusFx, focus12]
    .map((rows) => rows?.[0]?.Data)
    .filter((date): date is string => Boolean(date))
    .sort()
  facts.focusDate = focusDates.at(-1) ?? null

  const ipcaFocus = focusIpca?.[0]
  if (ipcaFocus && Number.isFinite(ipcaFocus.Mediana)) {
    facts.focusIpcaYear = ipcaFocus.Mediana
    stats.push({
      id: "focus-ipca",
      group: "Inflação",
      label: `Focus IPCA ${year}`,
      value: pct(ipcaFocus.Mediana),
      detail: focusDetail(focusIpca ?? [], 2, "%"),
    })
  }

  const ipca12Focus = focus12?.[0]
  if (ipca12Focus && Number.isFinite(ipca12Focus.Mediana)) {
    facts.focusIpca12m = ipca12Focus.Mediana
    stats.push({
      id: "focus-ipca-12",
      group: "Inflação",
      label: "Focus IPCA 12 meses",
      value: pct(ipca12Focus.Mediana),
      detail: focusDetail(focus12 ?? [], 2, "%"),
    })
  }

  const pib = focusPib?.[0]
  if (pib && Number.isFinite(pib.Mediana)) {
    facts.focusPibYear = pib.Mediana
    stats.push({
      id: "focus-pib",
      group: "Atividade",
      label: `Focus PIB ${year}`,
      value: pct(pib.Mediana),
      detail: focusDetail(focusPib ?? [], 2, "%"),
    })
  }

  const pibNext = focusPibNext?.[0]
  if (pibNext && Number.isFinite(pibNext.Mediana)) {
    facts.focusPibNext = pibNext.Mediana
    stats.push({
      id: "focus-pib-next",
      group: "Atividade",
      label: `Focus PIB ${year + 1}`,
      value: pct(pibNext.Mediana),
      detail: focusDetail(focusPibNext ?? [], 2, "%"),
    })
  }

  const selicFocus = focusSelic?.[0]
  if (selicFocus && Number.isFinite(selicFocus.Mediana)) {
    facts.focusSelicNext = selicFocus.Mediana
    stats.push({
      id: "focus-selic",
      group: "Juros",
      label: `Focus Selic fim de ${year + 1}`,
      value: pct(selicFocus.Mediana),
      detail: focusDetail(focusSelic ?? [], 2, "%"),
    })
  }

  const fx = focusFx?.[0]
  if (fx && Number.isFinite(fx.Mediana)) {
    facts.focusFxYear = fx.Mediana
    stats.push({
      id: "focus-fx",
      group: "Câmbio",
      label: `Focus câmbio fim de ${year}`,
      value: `R$ ${formatNumber(fx.Mediana, 2)}`,
      detail: focusDetail(focusFx ?? [], 2, ""),
    })
  }

  if (facts.selic != null && facts.focusIpca12m != null) {
    const real = ((1 + facts.selic / 100) / (1 + facts.focusIpca12m / 100) - 1) * 100
    stats.push({
      id: "juro-real",
      group: "Juros",
      label: "Juro real ex-ante",
      value: pct(real),
      detail: "Selic meta descontada do IPCA esperado em 12 meses pelo Focus",
    })
  }

  return { stats, facts, failed: seriesFailed && focusFailed }
}
