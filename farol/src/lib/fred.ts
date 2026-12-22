import { mkdir, readFile, rename, writeFile } from "node:fs/promises"
import path from "node:path"
import { execFile } from "node:child_process"
import { promisify } from "node:util"

/** Observação: dia (AAAA-MM-DD) e valor, em ordem de data. */
export type Point = { day: string; value: number }

export function parseFred(csv: string): Point[] {
  return csv
    .trim()
    .split(/\r?\n/)
    .slice(1)
    .flatMap((line) => {
      const [day, raw] = line.split(",")
      const value = Number(raw)
      return /^\d{4}-\d{2}-\d{2}$/.test(day) && raw?.trim() && Number.isFinite(value) ? [{ day, value }] : []
    })
}

// O FRED é lento para IP de servidor e derruba rajada: pedir as dez séries
// em paralelo estoura o prazo e a camada Macro nasce sem leitura. Na versão
// do Claude isso não aparece porque as séries vêm pelo TradingView, poucas
// por vez e guardadas no navegador. Aqui o equivalente é: poucas por vez,
// com nova tentativa, e cache em disco — são dados mensais/semanais, então
// a primeira carga paga o custo e as edições seguintes leem do disco.
const CACHE_FILE = path.join(/* turbopackIgnore: true */ process.cwd(), "dados", "fred-cache.json")
const FRESH_MS = 12 * 3_600_000

type CacheEntry = { at: number; points: Point[] }
type Cache = Record<string, CacheEntry>

async function readCache(): Promise<Cache> {
  try {
    return JSON.parse(await readFile(CACHE_FILE, "utf8")) as Cache
  } catch {
    return {}
  }
}

async function writeCache(cache: Cache): Promise<void> {
  await mkdir(path.dirname(CACHE_FILE), { recursive: true })
  const temp = `${CACHE_FILE}.tmp`
  await writeFile(temp, JSON.stringify(cache))
  await rename(temp, CACHE_FILE)
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

const run = promisify(execFile)

// O FRED derruba o fetch do Node com User-Agent de navegador vindo de IP de
// servidor (a requisicao pendura ate o prazo), mas responde em segundos para
// cliente padrao do curl do sistema (UA proprio pendura), que atravessa o proxy;
// sem curl, cai para o fetch com identificacao propria.
async function fetchCsv(url: string): Promise<string> {
  try {
    const { stdout } = await run("curl", ["-fsS", "-m", "30", url], {
      maxBuffer: 4 * 1024 * 1024,
    })
    return stdout
  } catch {
    const response = await fetch(url, {
      signal: AbortSignal.timeout(20_000),
      headers: { "User-Agent": "Farol/0.1 (morning call pessoal)", Accept: "text/csv" },
    })
    if (!response.ok) throw new Error(`FRED respondeu ${response.status}`)
    return response.text()
  }
}

async function fetchFred(id: string, since: string): Promise<Point[]> {
  const key = `${id}:${since}`
  const cache = await readCache()
  const cached = cache[key]
  if (cached && Date.now() - cached.at < FRESH_MS) return cached.points

  let lastError: unknown = null
  for (const backoff of [0, 2_000, 5_000]) {
    if (backoff > 0) await wait(backoff)
    try {
      const points = parseFred(
        await fetchCsv(`https://fred.stlouisfed.org/graph/fredgraph.csv?id=${id}&cosd=${since}`),
      )
      if (points.length === 0) throw new Error(`FRED sem dados para ${id}`)
      cache[key] = { at: Date.now(), points }
      await writeCache(cache).catch(() => {})
      return points
    } catch (error) {
      lastError = error
    }
  }
  // Sem rede, série velha em disco vale mais que camada sem leitura:
  // os marcadores são mensais e a direção muda devagar.
  if (cached) return cached.points
  throw lastError instanceof Error ? lastError : new Error(`FRED sem dados para ${id}`)
}

// No maximo tres series por vez: rajada de dez derruba, uma por vez estoura
// o prazo de 60s do prerender no build.
let running = 0
const waiting: Array<() => void> = []

async function limited<T>(task: () => Promise<T>): Promise<T> {
  if (running >= 3) await new Promise<void>((resolve) => waiting.push(resolve))
  running += 1
  try {
    return await task()
  } finally {
    running -= 1
    waiting.shift()?.()
  }
}

export async function loadFred(id: string, since: string): Promise<Point[]> {
  return limited(() => fetchFred(id, since))
}
