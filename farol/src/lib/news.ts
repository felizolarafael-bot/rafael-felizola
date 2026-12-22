import { dayKey } from "@/lib/format"
import { getText } from "@/lib/http"
import type { Desk, Story } from "@/lib/types"

type Feed = {
  url: string
  source: string
  fallback: Desk | null
}

const FEEDS: Feed[] = [
  {
    url: "https://g1.globo.com/dynamo/economia/rss2.xml",
    source: "g1 Economia",
    fallback: null,
  },
  {
    url: "https://g1.globo.com/dynamo/mundo/rss2.xml",
    source: "g1 Mundo",
    fallback: null,
  },
  {
    url: "https://agenciabrasil.ebc.com.br/rss/economia/feed.xml",
    source: "Agência Brasil",
    fallback: null,
  },
  {
    url: "https://agenciabrasil.ebc.com.br/rss/internacional/feed.xml",
    source: "Agência Brasil",
    fallback: null,
  },
  {
    url: "https://www.infomoney.com.br/feed/",
    source: "InfoMoney",
    fallback: null,
  },
  {
    url: "https://feeds.bbci.co.uk/portuguese/rss.xml",
    source: "BBC Brasil",
    fallback: null,
  },
]

const MACRO = [
  "selic",
  "copom",
  "ipca",
  "inflacao",
  "juros",
  "pib",
  "fiscal",
  "deficit",
  "divida",
  "orcamento",
  "arrecadacao",
  "banco central",
  "federal reserve",
  "fomc",
  "ecb",
  "bce",
  "payroll",
  "gdp",
  "inflation",
  "desemprego",
  "desocupacao",
  "recessao",
  "atividade economica",
  "tesouro",
  "superavit",
  "tarifa",
  "tarifas",
  "politica monetaria",
  "rate decision",
  "interest rate",
]

const GEO = [
  "guerra",
  "ucrania",
  "russia",
  "china",
  "taiwan",
  "israel",
  "gaza",
  "iran",
  "war",
  "attack",
  "strike",
  "conflict",
  "tariff",
  "sancao",
  "sanctions",
  "otan",
  "nato",
  "eleicao",
  "election",
  "conflito",
  "diplomacia",
  "oriente medio",
  "coreia",
  "siria",
  "hamas",
  "putin",
  "zelensky",
  "trump",
  "ceasefire",
  "missile",
  "invasao",
  "fronteira",
  "brics",
  "ukraine",
  "military",
  "troops",
]

const MARKETS = [
  "ibovespa",
  "bovespa",
  "bolsa",
  "dolar",
  "petroleo",
  "brent",
  "wti",
  "ouro",
  "bitcoin",
  "acoes",
  "petrobras",
  "wall street",
  "nasdaq",
  "treasury",
  "pregao",
  "commodity",
  "commodities",
  "dividend",
  "balanco",
  "s&p",
  "futures",
  "shares",
  "stocks",
  "oil",
  "gold",
]

/** Nomes que, sem acento ou maiúscula, viram outra palavra: Irã/irá, Vale/vale. */
const IRAN = /(?:^|[^\p{L}])Irã(?:$|[^\p{L}])/u
const VALE = /(?:^|[^\p{L}])Vale(?:$|[^\p{L}])(?!\s*(?:a pena|a partir|d[oae]s?\b|lembrar|tudo|mais|menos))/u

/** Preço em movimento: a manchete é de mercado mesmo que cite guerra. */
const PRICE_MOVE =
  /\b(?:petroleo|brent|wti|ouro|dolar|ibovespa|bolsas?|oil|gold|stocks|shares)\b.*\b(?:fecham?|sobem?|caem?|cai|em alta|em queda|disparam?|recuam?|avancam?|rises?|falls?|jumps?|slides?|prices?)\b/

/** Acidente ou mortes numa mina de ouro ou poço não é notícia de mercado. */
const DEATHS = /\b(?:kills?|killed|dead|deaths?|mort[oea]s?|morrem|matam?|desabamento|collapse kills)\b/

/** Análise gráfica de minicontrato não é notícia. */
const CHART_TALK = /\b(?:mini ?dolar|mini ?indice|wdo\w*|win\w\d+|day trade)\b/

/**
 * Por que importa: a primeira regra que casar com o título vale.
 * Notícia sem consequência clara para os mercados não entra na edição.
 */
const WHY: [RegExp, string][] = [
  [/\bb3\b.*(?:pregao|horario|feriado)|nao tera pregao/, "Muda os dias e a liquidez para operar."],
  [/\b(?:focus|mercado (?:aumenta|reduz|eleva|corta|ve))\b/, "Mostra para onde vão as apostas de juros, inflação e dólar."],
  [/\b(?:copom|selic|galipolo)\b/, "Mexe direto com juros futuros, bolsa e dólar."],
  [/\b(?:ipca|inflacao)\b/, "Inflação define até onde os juros podem cair."],
  [/\b(?:fed|federal reserve|fomc|powell|warsh)\b/, "Juro americano puxa o dólar e o apetite por risco no mundo."],
  [/\b(?:fiscal|deficit|superavit|orcamento|divida publica|arrecadacao|tesouro nacional|reforma tributaria|gastos)\b/, "Risco fiscal pesa nos juros longos e no dólar."],
  [/\b(?:petroleo|brent|opep)\b/, "Move a Petrobras, a inflação e o humor com emergentes."],
  [/\b(?:israel|gaza|hamas|houthis?|iemen|oriente medio|hezbollah|ormuz)\b/, "Conflito na região pode mexer com o petróleo e a busca por proteção."],
  [/\b(?:ucrania|russia|putin|zelensky|otan)\b/, "A guerra afeta energia, grãos e a busca por proteção."],
  [/\b(?:chips?|semicondutores?|nvidia|inteligencia artificial)\b/, "Tecnologia puxa a bolsa americana, para cima e para baixo."],
  [/\b(?:tarifas?|tarifaco|sancao|sancoes)\b/, "Barreira comercial afeta exportadoras, inflação e dólar."],
  [/\bterras raras\b/, "Disputa por minerais afeta mineradoras e a relação entre EUA e China."],
  [/\b(?:china|chines\w*)\b/, "A China dita a demanda por minério e commodities do Brasil."],
  [/\b(?:payroll|desemprego|desocupacao|vagas)\b/, "Emprego forte segura juros altos; fraco abre espaço para cortes."],
  [/\b(?:pib|recessao|atividade economica)\b/, "Crescimento é um dos dois lados do regime do Farol."],
  [/\b(?:petrobras|minerio)\b/, "Papel de grande peso no Ibovespa."],
  [/\b(?:dolar|ibovespa|bolsas?|wall street|nasdaq|s&p)\b/, "Resume o humor do mercado na sessão."],
  [/\b(?:ouro|bitcoin)\b/, "Termômetro de proteção e de liquidez."],
  [/\beleic(?:ao|oes)\b/, "Eleição muda a expectativa para gastos, juros e câmbio."],
]

export function whyItMatters(title: string): string | null {
  const plain = normalize(title)
  if (CHART_TALK.test(plain)) return null
  if (IRAN.test(title.normalize("NFC"))) return "O Irã é peça central no risco do petróleo."
  if (VALE.test(title.normalize("NFC"))) return "Papel de grande peso no Ibovespa."
  return WHY.find(([rule]) => rule.test(plain))?.[1] ?? null
}

/** Notícia vale por um dia e meio; no fim de semana e na segunda, por três dias. */
function maxAge(now: Date): number {
  const weekday = new Date(`${dayKey(now)}T12:00:00Z`).getUTCDay()
  return (weekday <= 1 || weekday === 6 ? 72 : 36) * 3_600_000
}

function normalize(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
}

const DISASTER = ["terremoto", "earthquake", "ciclone", "furacao", "enchente", "inundacao", "deslizamento"]

function mentions(text: string, terms: string[]): boolean {
  return score(text, terms) > 0
}

function score(text: string, terms: string[]): number {
  const haystack = normalize(text)
  let total = 0
  for (const term of terms) {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    const plural = term.endsWith("s") ? "" : "s?"
    if (new RegExp(`(?:^|[^a-z0-9])${escaped}${plural}(?:$|[^a-z0-9])`).test(haystack)) {
      total += term.length > 6 ? 2 : 1
    }
  }
  return total
}

const WEAK = ["trump"]
const SOFT = ["k-pop", "kpop", "celebridade", "novela", "big brother", "reality show"]

export function assignDesk(title: string, fallback: Desk | null): Desk | null {
  if (mentions(title, SOFT)) return null
  if (mentions(title, DISASTER) && !mentions(title, MARKETS)) return null
  const macro = score(title, MACRO)
  const name = title.normalize("NFC")
  const iran = IRAN.test(name) ? 1 : 0
  const vale = VALE.test(name) ? 1 : 0
  const geo = score(title, GEO) + iran
  const markets = score(title, MARKETS) + vale
  const best = Math.max(macro, geo, markets)
  const strong =
    iran +
    vale +
    score(title, MACRO.filter((term) => !WEAK.includes(term))) +
    score(title, GEO.filter((term) => !WEAK.includes(term))) +
    score(title, MARKETS.filter((term) => !WEAK.includes(term)))
  if (best === 0) return fallback
  if (strong === 0) return null
  const plain = normalize(title)
  const priceMove = PRICE_MOVE.test(plain)
  if (markets === best && priceMove) return "markets"
  if (markets > Math.max(macro, geo) && DEATHS.test(plain)) return null
  const winners: Desk[] = []
  if (macro === best) winners.push("macro")
  if (geo === best) winners.push("geo")
  if (markets === best) winners.push("markets")
  if (fallback && winners.includes(fallback)) return fallback
  return winners[0] ?? fallback
}

function decodeEntities(value: string): string {
  return value
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => safeCode(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, num: string) => safeCode(Number(num)))
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
}

function safeCode(code: number): string {
  if (!Number.isFinite(code) || code < 32 || code === 127 || code > 0x10ffff) return ""
  return String.fromCodePoint(code)
}

function clean(value: string): string {
  const unwrapped = value.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
  const decoded = decodeEntities(unwrapped)
  const stripped = decoded
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
  return decodeEntities(stripped).replace(/\s+/g, " ").trim()
}

function tag(block: string, name: string): string {
  const match = block.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, "i"))
  return match ? clean(match[1]) : ""
}

function safeHttpUrl(value: string): string | null {
  try {
    const url = new URL(value.trim())
    if (url.protocol !== "https:" && url.protocol !== "http:") return null
    return url.toString()
  } catch {
    return null
  }
}

function tidy(text: string): string {
  return text
    .replace(/"?\s*data-[a-z-]+="[^"]*"?/gi, " ")
    .replace(/\([^)]*(?:Foto|Photo|Imagem):[^)]*\)\s*\/?>/gi, " ")
    .replace(/\s*The post .*$/i, "")
    .replace(/\b(de|do|da|dos|das|no|na|nos|nas|em|que|a|o)\s+\1\b/gi, (pair) => pair.split(/\s+/)[0] ?? pair)
    .replace(/\s+/g, " ")
    .trim()
}

function dropCaption(text: string): string {
  const credit = /(?:\/Reuters|\/AFP|\/AP|via BBC)\s+([A-ZÀ-Ý].*)/
  const match = credit.exec(text)
  if (!match || match.index > 220 || !match[1]) return text
  return match[1].trim()
}

function firstUseful(text: string): string {
  for (const part of text.split(/(?<=[.!?])\s+/)) {
    const sentence = part.trim()
    if (sentence.length < 48) continue
    if (/\d%a\b/i.test(sentence)) continue
    if (normalize(sentence).startsWith("entenda o que faz")) continue
    if (sentence.length <= 190) return sentence
    return `${sentence.slice(0, 187).replace(/\s+\S*$/, "")}…`
  }
  return ""
}

function excerpt(title: string, subtitle: string, raw: string): string {
  for (const source of [subtitle, raw]) {
    if (!source) continue
    let text = dropCaption(source.replace(/^Logo Agência Brasil\s*/i, ""))
    if (normalize(text).startsWith(normalize(title))) {
      text = text.slice(title.length).replace(/^[\s:—–-]+/, "")
    }
    const sentence = firstUseful(tidy(text))
    if (sentence) return sentence
  }
  return ""
}

function storyId(href: string): string {
  let hash = 0
  for (let index = 0; index < href.length; index += 1) {
    hash = (hash * 31 + href.charCodeAt(index)) >>> 0
  }
  return hash.toString(36)
}

function parseFeed(xml: string, feed: Feed, now: Date): Story[] {
  const stories: Story[] = []
  const matcher = /<item\b[^>]*>([\s\S]*?)<\/item>/gi
  let match: RegExpExecArray | null
  while ((match = matcher.exec(xml)) && stories.length < 20) {
    const block = match[1]
    const title = tag(block, "title")
    const href = safeHttpUrl(tag(block, "link"))
    if (!title || !href) continue
    const description = tag(block, "description")
    const subtitle = tag(block, "atom:subtitle")
    const desk = assignDesk(title, feed.fallback)
    const why = whyItMatters(title)
    if (!desk || !why) continue
    const publishedRaw = tag(block, "pubDate") || tag(block, "dc:date")
    const publishedAt = publishedRaw && !Number.isNaN(Date.parse(publishedRaw)) ? new Date(publishedRaw).toISOString() : null
    if (!publishedAt || now.getTime() - Date.parse(publishedAt) > maxAge(now)) continue
    stories.push({
      id: storyId(href),
      title,
      href,
      source: feed.source,
      excerpt: excerpt(title, subtitle, description),
      publishedAt,
      desk,
      why,
    })
  }
  return stories
}

function byTime(a: Story, b: Story): number {
  return (b.publishedAt ? Date.parse(b.publishedAt) : 0) - (a.publishedAt ? Date.parse(a.publishedAt) : 0)
}

function storyKey(story: Story): string {
  return normalize(story.title).replace(/[^a-z0-9]+/g, " ").trim()
}

function marketTopic(title: string): string | null {
  const text = normalize(title)
  if (/\bdolar\b/.test(text)) return "dolar"
  if (/\bibovespa\b/.test(text) || /\bbovespa\b/.test(text)) return "ibov"
  return null
}

function nearDuplicate(story: Story, chosen: Story[]): boolean {
  if (story.desk === "markets") {
    const topic = marketTopic(story.title)
    if (
      topic &&
      chosen.filter((other) => other.desk === "markets" && marketTopic(other.title) === topic).length >= 2
    ) {
      return true
    }
  }
  const words = new Set(storyKey(story).split(" ").filter((word) => word.length > 3))
  if (words.size < 3) return false
  return chosen.some((other) => {
    const otherWords = storyKey(other).split(" ").filter((word) => word.length > 3)
    const overlap = otherWords.filter((word) => words.has(word)).length
    return overlap >= 4 && overlap / Math.max(words.size, otherWords.length) >= 0.55
  })
}

/** Até três por mesa: primeiro uma de cada fonte, depois as mais recentes. */
export function pick(stories: Story[], limit = 3): Story[] {
  const sorted = [...stories].sort(byTime)
  const sources = new Set<string>()
  const first = sorted.filter((story) => !sources.has(story.source) && sources.add(story.source))
  const chosen: Story[] = []
  for (const story of [...first, ...sorted]) {
    if (chosen.length >= limit) break
    const seen = chosen.some((other) => other.href === story.href || storyKey(other) === storyKey(story))
    if (!seen && !nearDuplicate(story, chosen)) chosen.push(story)
  }
  return chosen.sort(byTime)
}

export async function loadDesks(now: Date): Promise<Record<Desk, Story[]>> {
  const fetched = await Promise.all(
    FEEDS.map(async (feed) => {
      try {
        const xml = await getText(feed.url)
        return parseFeed(xml, feed, now)
      } catch {
        return []
      }
    }),
  )
  const all = fetched.flat()
  const seen = new Set<string>()
  const unique = all.filter((story) => {
    const key = normalize(story.title).replace(/[^a-z0-9]+/g, " ").trim()
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
  return {
    macro: pick(unique.filter((story) => story.desk === "macro")),
    geo: pick(unique.filter((story) => story.desk === "geo")),
    markets: pick(unique.filter((story) => story.desk === "markets")),
  }
}
