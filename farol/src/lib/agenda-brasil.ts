import type { CalendarImpact } from "@/lib/types"

export type LocalEvent = { title: string; at: string; impact: CalendarImpact; detail: string }

/**
 * Agenda do Brasil. A fonte internacional do calendário não cobre o país,
 * então as datas oficiais ficam aqui. Horários em Brasília/Fortaleza (UTC-3).
 *
 * Copom: calendário de 2027 divulgado pelo Banco Central em 23/06/2026.
 * IBGE: calendário de indicadores conjunturais. Para acrescentar uma data, inclua uma linha em IBGE.
 */
const COPOM_DECISIONS = [
  "2027-01-27",
  "2027-03-17",
  "2027-04-28",
  "2027-06-16",
  "2027-08-04",
  "2027-09-22",
  "2027-10-27",
  "2027-12-08",
]

/** A ata sai na terça seguinte, salvo exceção: 2 de novembro é feriado. */
const MINUTES_EXCEPTIONS: Record<string, string> = { "2027-10-27": "2027-11-03" }

const IBGE: { date: string; title: string; detail: string }[] = [
  { date: "2026-12-23", title: "IPCA-15", detail: "referência: dezembro de 2026" },
  { date: "2027-01-12", title: "IPCA", detail: "referência: dezembro de 2026" },
]

function addDays(day: string, days: number): string {
  return new Date(Date.parse(`${day}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10)
}

export const BRAZIL_EVENTS: LocalEvent[] = [
  ...COPOM_DECISIONS.flatMap((day): LocalEvent[] => [
    { title: "Decisão do Copom sobre a Selic", at: `${day}T18:30:00-03:00`, impact: "high", detail: "a partir deste horário" },
    {
      title: "Ata do Copom",
      at: `${MINUTES_EXCEPTIONS[day] ?? addDays(day, 6)}T08:00:00-03:00`,
      impact: "medium",
      detail: `reunião encerrada em ${day.split("-").reverse().join("/")}`,
    },
  ]),
  ...IBGE.map(
    (row): LocalEvent => ({ title: row.title, at: `${row.date}T09:00:00-03:00`, impact: "high", detail: row.detail }),
  ),
]

export const LAST_IBGE_DATE = IBGE.map((row) => row.date).sort().at(-1) ?? ""
