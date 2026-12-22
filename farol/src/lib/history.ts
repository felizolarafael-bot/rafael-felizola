import { mkdir, readFile, rename, writeFile } from "node:fs/promises"
import path from "node:path"
import { clock, dayKey } from "@/lib/format"
import { getJson } from "@/lib/http"
import { parseBars, type Bar, type YahooChart } from "@/lib/markets"
import type { Call, Verdict, Vote } from "@/lib/verdict"

/** Uma leitura por dia útil: a primeira a partir das 5h. */
export type Entry = {
  day: string
  time: string
  call: Call
  layers: Record<string, Vote | null>
  blocks: Record<string, Vote | null>
}

export type Row = Entry & { counted: boolean; spx: number | null; ibov: number | null; hit: boolean | null }

export type Score = { rows: Row[]; judged: number; hits: number; upDays: number; neutral: number }

export type Change = { since: string; before: Call; lines: string[] }

const FIRST_HOUR = "05h00"
/** Depois da abertura da B3 a leitura já viu parte do pregão e não vale para o placar. */
const LAST_HOUR = "10h00"

const FILE = path.join(/* turbopackIgnore: true */ process.cwd(), "dados", "historico.json")

export function toEntry(verdict: Verdict, now: Date): Entry | null {
  const day = dayKey(now)
  const time = clock(now.toISOString())
  const weekday = new Date(`${day}T12:00:00Z`).getUTCDay()
  if (!verdict.call || weekday === 0 || weekday === 6 || time < FIRST_HOUR) return null
  return {
    day,
    time,
    call: verdict.call,
    layers: Object.fromEntries(verdict.layers.map((layer) => [layer.name, layer.vote])),
    blocks: Object.fromEntries(verdict.blocks.map((block) => [block.label, block.vote])),
  }
}

/** A primeira leitura do dia fica; as seguintes não reescrevem o que foi dito de manhã. */
export function addEntry(entries: Entry[], entry: Entry | null): Entry[] {
  if (!entry || entries.some((item) => item.day === entry.day)) return entries
  return [...entries, entry].sort((a, b) => a.day.localeCompare(b.day))
}

const SIDE: Record<string, string> = { "1": "a favor", "0": "sem lado", "-1": "contra", null: "sem leitura" }

export function compare(entries: Entry[], verdict: Verdict, now: Date): Change | null {
  const before = entries.filter((entry) => entry.day < dayKey(now)).at(-1)
  if (!before || !verdict.call) return null
  const lines: string[] = []
  const check = (name: string, old: Vote | null | undefined, current: Vote | null) => {
    if (old === undefined || old === current) return
    lines.push(`${name}: de ${SIDE[String(old)]} para ${SIDE[String(current)]}`)
  }
  for (const layer of verdict.layers) check(layer.name, before.layers[layer.name], layer.vote)
  for (const block of verdict.blocks) check(block.label, before.blocks[block.label], block.vote)
  return { since: before.day, before: before.call, lines }
}

function dayChange(bars: Bar[], day: string): number | null {
  const index = bars.findIndex((bar) => bar.day === day)
  return index > 0 ? (bars[index].close / bars[index - 1].close - 1) * 100 : null
}

export function score(entries: Entry[], bars: { spx: Bar[]; ibov: Bar[] }, now: Date): Score {
  const today = dayKey(now)
  const rows = entries.map((entry): Row => {
    const done = entry.day < today
    const spx = done ? dayChange(bars.spx, entry.day) : null
    const ibov = done ? dayChange(bars.ibov, entry.day) : null
    const counted = entry.time < LAST_HOUR
    const hit = !counted || spx == null || entry.call === "neutro" ? null : entry.call.startsWith("risk-on") ? spx > 0 : spx < 0
    return { ...entry, counted, spx, ibov, hit }
  })
  const judged = rows.filter((row) => row.hit != null)
  return {
    rows: rows.reverse(),
    judged: judged.length,
    hits: judged.filter((row) => row.hit).length,
    upDays: judged.filter((row) => (row.spx ?? 0) > 0).length,
    neutral: rows.filter((row) => row.call === "neutro" && row.counted).length,
  }
}

async function read(): Promise<Entry[]> {
  let text: string
  try {
    text = await readFile(FILE, "utf8")
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return []
    throw error
  }
  const data: unknown = JSON.parse(text)
  if (!Array.isArray(data)) throw new Error("Histórico em formato inesperado")
  return data as Entry[]
}

async function loadBars(symbol: string): Promise<Bar[]> {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=1y`
  return parseBars(await getJson<YahooChart>(url))?.bars ?? []
}

export async function track(verdict: Verdict, now: Date): Promise<{ change: Change | null; score: Score }> {
  // Arquivo ilegível interrompe aqui: gravar por cima apagaria o histórico.
  const saved = await read()
  const entries = addEntry(saved, toEntry(verdict, now))
  if (entries !== saved) {
    await mkdir(path.dirname(FILE), { recursive: true })
    await writeFile(`${FILE}.tmp`, `${JSON.stringify(entries, null, 2)}\n`)
    await rename(`${FILE}.tmp`, FILE)
  }
  const past = entries.some((entry) => entry.day < dayKey(now))
  const [spx, ibov] = past
    ? await Promise.all([loadBars("^GSPC").catch(() => []), loadBars("^BVSP").catch(() => [])])
    : [[], []]
  return { change: compare(entries, verdict, now), score: score(entries, { spx, ibov }, now) }
}
