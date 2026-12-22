import { RefreshButton } from "@/components/refresh-button"

// Versao publica (site): sem botao de atualizar, sem tetos de alocacao e sem
// percentuais historicos; so a leitura do dia, com aviso no rodape.
const PUBLIC = process.env.NEXT_PUBLIC_FAROL_PUBLIC === "1"
import { LAST_IBGE_DATE } from "@/lib/agenda-brasil"
import { clock, dayKey, editionNumber, formatNumber, longDate } from "@/lib/format"
import { WIND_LABEL, type Lean, type Liquidity } from "@/lib/liquidity"
import { QUADRANTS, quadrantInfo, type Marker, type QuadrantInfo, type Regime } from "@/lib/regime"
import type { Change, Score } from "@/lib/history"
import type { Scenario } from "@/lib/scenarios"
import type { Call, Reason, Verdict, Vote } from "@/lib/verdict"
import type { AgendaItem, Desk, Edition, Quote, Stat, Story } from "@/lib/types"

const GROUPS = ["Juros", "Inflação", "Atividade", "Câmbio"] as const

const DESKS: { id: Desk; title: string; empty: string }[] = [
  {
    id: "macro",
    title: "Macroeconomia",
    empty: "Sem manchete nova de macroeconomia nas últimas horas.",
  },
  {
    id: "geo",
    title: "Geopolítica",
    empty: "Sem manchete nova de geopolítica nas últimas horas.",
  },
  {
    id: "markets",
    title: "Mercados",
    empty: "Sem manchete nova de mercados nas últimas horas.",
  },
]

function quoteText(quote: Quote): string {
  const amount = formatNumber(quote.price, quote.digits)
  if (quote.id === "ibov") return formatNumber(quote.price, 0)
  return `${quote.prefix}${amount}${quote.suffix}`
}

function tone(changePct: number): string {
  if (changePct > 0.08) return "text-[#8fd0ad]"
  if (changePct < -0.08) return "text-[#f0a3a3]"
  return "text-[#cfc6b8]"
}


function sessionNote(quote: Quote, nowIso: string): string {
  if (!quote.marketTime || dayKey(new Date(quote.marketTime)) === dayKey(new Date(nowIso))) return "no dia"
  const [, month, day] = dayKey(new Date(quote.marketTime)).split("-")
  return `em ${day}/${month}`
}

function Spark({ values, positive }: { values: number[]; positive: boolean }) {
  if (values.length < 2) return null
  const min = Math.min(...values)
  const max = Math.max(...values)
  const width = 68
  const height = 26
  const path = values
    .map((value, index) => {
      const x = (index / (values.length - 1)) * width
      const y = max === min ? height / 2 : ((max - value) / (max - min)) * (height - 2) + 1
      return `${index === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`
    })
    .join(" ")
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true" className="shrink-0">
      <path d={path} fill="none" stroke={positive ? "#8fd0ad" : "#f0a3a3"} strokeWidth="1.5" />
    </svg>
  )
}

function storyTime(iso: string | null, nowIso: string): string {
  if (!iso) return ""
  const published = new Date(iso)
  const now = new Date(nowIso)
  const key = (date: Date) =>
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Fortaleza",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(date)
  const hour = clock(iso)
  if (key(published) === key(now)) return `hoje, ${hour}`
  const yesterday = new Date(now.getTime() - 86_400_000)
  if (key(published) === key(yesterday)) return `ontem, ${hour}`
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Fortaleza",
    day: "numeric",
    month: "short",
  }).format(published)
}

function StoryList({ stories, nowIso }: { stories: Story[]; nowIso: string }) {
  return (
    <div className="space-y-5">
      {stories.map((story, index) => (
        <article key={story.id} className={index === 0 ? "" : "border-t border-rule pt-4"}>
          <p className="text-[11px] tracking-[0.16em] text-brass uppercase">
            {story.source}
            {storyTime(story.publishedAt, nowIso) ? ` · ${storyTime(story.publishedAt, nowIso)}` : ""}
          </p>
          <h3 className={index === 0 ? "mt-2 font-serif text-[1.65rem] leading-tight" : "mt-2 font-serif text-xl leading-snug"}>
            <a
              href={story.href}
              target="_blank"
              rel="noopener noreferrer"
              className="underline decoration-transparent underline-offset-4 transition hover:decoration-ink"
            >
              {story.title}
              <span className="sr-only">, no {story.source}. Abre em outra página.</span>
            </a>
          </h3>
          <p className="mt-2 text-sm leading-6">{story.why}</p>
          {index === 0 && story.excerpt ? <p className="mt-1 text-sm leading-6 text-ink-soft">{story.excerpt}</p> : null}
        </article>
      ))}
    </div>
  )
}

function StatGroup({ title, items }: { title: string; items: Stat[] }) {
  if (items.length === 0) return null
  return (
    <div className="border-b border-rule py-4">
      <h3 className="text-[11px] tracking-[0.18em] text-brass uppercase">{title}</h3>
      <dl className="mt-3 space-y-3">
        {items.map((item) => (
          <div key={item.id}>
            <div className="flex items-baseline justify-between gap-4">
              <dt className="text-sm">{item.label}</dt>
              <dd className="shrink-0 whitespace-nowrap font-serif text-xl leading-none">{item.value}</dd>
            </div>
            <p className="mt-1 text-xs leading-5 text-ink-soft">{item.detail}</p>
          </div>
        ))}
      </dl>
    </div>
  )
}

function impactLabel(impact: AgendaItem["impact"]): string {
  return impact === "high" ? "Alto" : "Médio"
}

function groupAgenda(items: AgendaItem[]): { day: string; items: AgendaItem[] }[] {
  const groups: { day: string; items: AgendaItem[] }[] = []
  for (const item of items) {
    const last = groups[groups.length - 1]
    if (last && last.day === item.dayLabel) {
      last.items.push(item)
      continue
    }
    groups.push({ day: item.dayLabel, items: [item] })
  }
  return groups
}

function callTone(call: Call | null): string {
  if (call?.startsWith("risk-on")) return "text-[#1f6b47]"
  if (call?.startsWith("risk-off")) return "text-[#a32a2a]"
  return "text-ink"
}

function voteTone(vote: Vote | null): string {
  if (vote === 1) return "text-[#1f6b47]"
  if (vote === -1) return "text-[#a32a2a]"
  return "text-ink-soft"
}

function Reasons({ title, items, tone }: { title: string; items: Reason[]; tone: string }) {
  return (
    <div>
      <h3 className={`border-b border-ink pb-2 font-serif text-xl ${tone}`}>
        {title} ({items.length})
      </h3>
      {items.length === 0 ? (
        <p className="py-3 text-sm text-ink-soft">Nenhum motivo deste lado.</p>
      ) : (
        <ul>
          {items.map((item) => (
            <li key={`${item.layer}-${item.text}`} className="flex items-baseline justify-between gap-4 border-b border-rule py-2 text-sm leading-6">
              <span>{item.text}</span>
              <span className="shrink-0 text-xs text-ink-soft">{item.layer}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function ChangeLine({ verdict, change }: { verdict: Verdict; change: Change | null }) {
  const day = change ? change.since.split("-").reverse().slice(0, 2).join("/") : ""
  return (
    <div className="mt-6 border-b border-rule pb-6">
      <h3 className="font-serif text-xl">O que mudou</h3>
      {!change ? (
        <p className="mt-2 text-sm leading-6 text-ink-soft">
          Esta é a primeira leitura guardada. A comparação aparece a partir do próximo dia útil.
        </p>
      ) : (
        <>
          <p className="mt-2 text-base leading-7">
            {change.before === verdict.call
              ? `O veredito é o mesmo de ${day}: ${change.before}.`
              : `Em ${day} era ${change.before}; agora é ${verdict.call}.`}
            {change.lines.length === 0 ? " Nenhuma camada ou bloco trocou de lado." : ""}
          </p>
          {change.lines.length > 0 ? (
            <ul className="mt-1 text-sm leading-6 text-ink-soft">
              {change.lines.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          ) : null}
        </>
      )}
    </div>
  )
}

function VerdictSection({ edition }: { edition: Edition }) {
  const { verdict, thesis } = edition
  return (
    <section id="hoje" className="scroll-mt-6">
      <div className="grid gap-8 border-b-2 border-ink pb-6 lg:grid-cols-[1.35fr_1fr]">
        <div>
          <h2 className="text-sm text-ink-soft">O dia é, às {clock(edition.generatedAt)}</h2>
          <p className={`mt-1 font-serif text-5xl leading-none text-balance sm:text-7xl ${callTone(verdict.call)}`}>
            {verdict.call ? verdict.call.charAt(0).toUpperCase() + verdict.call.slice(1) : "Sem leitura"}
          </p>
          <p className="mt-5 max-w-2xl font-serif text-[1.35rem] leading-8">
            {(verdict.call ? [thesis[0].replace(/^[^:]+: (.)/, (_, letter: string) => letter.toUpperCase()), ...thesis.slice(1)] : thesis).join(" ")}
          </p>
        </div>
        <dl className="self-end">
          {verdict.layers.map((layer) => (
            <div key={layer.name} className="flex items-baseline justify-between gap-4 border-t border-rule py-3">
              <dt className="text-sm">
                {layer.name}
                <span className="block text-xs leading-5 text-ink-soft">{layer.detail}</span>
              </dt>
              <dd className={`shrink-0 font-serif text-2xl leading-tight ${voteTone(layer.vote)}`}>{layer.label}</dd>
            </div>
          ))}
        </dl>
      </div>
      <ChangeLine verdict={verdict} change={edition.change} />
      <div className="mt-6 grid gap-8 md:grid-cols-2">
        <Reasons title="Motivos para risk-on" items={verdict.favor} tone="text-[#1f6b47]" />
        <Reasons title="Motivos para risk-off" items={verdict.against} tone="text-[#a32a2a]" />
      </div>
      {verdict.flat.length > 0 ? (
        <p className="mt-4 text-sm leading-6 text-ink-soft">Sem lado definido: {verdict.flat.join(", ")}.</p>
      ) : null}
      <details className="mt-6 border-t border-rule pt-3">
        <summary className="cursor-pointer py-1 text-sm">
          Gatilhos de risk-off: {verdict.triggers.filter((trigger) => trigger.on).length} de {verdict.triggers.length} ligados. Ver a regra
        </summary>
        <ul className="mt-2">
          {verdict.triggers.map((trigger) => (
            <li key={trigger.text} className="flex items-baseline justify-between gap-4 border-b border-rule py-2 text-sm leading-6">
              <span>{trigger.text}</span>
              <span className={`shrink-0 ${trigger.on ? "text-[#a32a2a]" : "text-ink-soft"}`}>
                {trigger.on == null ? "Sem leitura" : trigger.on ? "Ligado" : "Desligado"}
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-3 max-w-3xl text-xs leading-5 text-ink-soft">
          Macro, liquidez e dia valem um voto cada. Soma de 2 ou mais é risk-on; 1, risk-on fraco; 0, neutro; o mesmo vale
          para o lado negativo. No dia votam cinco blocos de ativos, e é preciso vantagem de dois. Um gatilho ligado basta
          para risk-off.
        </p>
      </details>
    </section>
  )
}

function EventsSection({ events, scenarios }: { events: AgendaItem[]; scenarios: Scenario[] }) {
  const rest = events.filter((item) => !scenarios.some((scenario) => scenario.item.id === item.id))
  return (
    <section id="eventos" className="mt-14 scroll-mt-6">
      <h2 className="border-b-2 border-ink pb-2 font-serif text-3xl">O que pode mexer com o mercado</h2>
      {events.length === 0 ? (
        <p className="mt-4 text-sm text-ink-soft">Sem evento de alto ou médio impacto à frente nesta semana.</p>
      ) : null}
      <ul>
        {scenarios.map(({ item, above, below }) => (
          <li key={item.id} className="grid gap-x-8 gap-y-2 border-b border-rule py-5 md:grid-cols-[1fr_1.6fr]">
            <div>
              <p className="text-sm text-ink-soft">
                {item.whenLabel} · {item.country}
              </p>
              <p className="mt-1 font-serif text-xl leading-snug">{item.title}</p>
              {item.detail ? <p className="mt-1 text-xs leading-5 text-ink-soft">{item.detail}</p> : null}
            </div>
            <div className="space-y-2 text-sm leading-6">
              <p>{above}</p>
              <p>{below}</p>
            </div>
          </li>
        ))}
      </ul>
      {rest.length > 0 ? (
        <p className="mt-4 text-sm leading-6 text-ink-soft">
          Também na agenda: {rest.map((item) => `${item.title} (${item.country}, ${item.whenLabel.toLowerCase()})`).join("; ")}.
        </p>
      ) : null}
    </section>
  )
}

function Scoreboard({ score }: { score: Score | null }) {
  if (!score) return null
  const percent = (part: number) => `${formatNumber((part / score.judged) * 100, 0)}%`
  const result = (value: number | null) => (value == null ? "aguardando" : `${value < 0 ? "−" : "+"}${formatNumber(Math.abs(value), 2)}%`)
  return (
    <section id="placar" className="mt-14 scroll-mt-6">
      <h2 className="border-b-2 border-ink pb-2 font-serif text-3xl">Placar</h2>
      <p className="mt-4 max-w-3xl text-base leading-7">
        {score.judged === 0
          ? "O placar começa quando o primeiro dia guardado fechar."
          : `Acertou o lado do S&P em ${score.hits} de ${score.judged} dias (${percent(score.hits)}). Dizer "sobe" todo dia teria acertado ${percent(score.upDays)}.`}
        {score.judged > 0 && score.judged < 60 ? " Com menos de 60 dias, isso ainda não prova nada." : ""}
      </p>
      <p className="mt-2 max-w-3xl text-xs leading-5 text-ink-soft">
        Vale a primeira leitura do dia, feita entre 5h e 10h. Risk-on acerta se o S&P fechar em alta; risk-off, em queda;
        neutro não conta.
      </p>
      {score.rows.length > 0 ? (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[32rem] text-left text-sm">
            <thead>
              <tr className="border-b border-ink text-xs text-ink-soft">
                <th scope="col" className="py-2 pr-4 font-normal">Dia</th>
                <th scope="col" className="py-2 pr-4 font-normal">Veredito da manhã</th>
                <th scope="col" className="py-2 pr-4 text-right font-normal">S&P 500</th>
                <th scope="col" className="py-2 pr-4 text-right font-normal">Ibovespa</th>
                <th scope="col" className="py-2 text-right font-normal">Placar</th>
              </tr>
            </thead>
            <tbody>
              {score.rows.slice(0, 10).map((row) => (
                <tr key={row.day} className="border-b border-rule">
                  <td className="py-2 pr-4">
                    {row.day.split("-").reverse().slice(0, 2).join("/")}, {row.time}
                  </td>
                  <td className={`py-2 pr-4 ${callTone(row.call)}`}>{row.call}</td>
                  <td className="py-2 pr-4 text-right">{result(row.spx)}</td>
                  <td className="py-2 pr-4 text-right">{result(row.ibov)}</td>
                  <td className="py-2 text-right text-ink-soft">
                    {row.hit != null ? (row.hit ? "acertou" : "errou") : !row.counted ? "após as 10h" : row.call === "neutro" ? "não conta" : "aguardando"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  )
}

function signed(value: number): string {
  return `${value < 0 ? "−" : "+"}${formatNumber(Math.abs(value), 1)}%`
}

function MarkerTable({ title, markers, up }: { title: string; markers: Marker[]; up: boolean | null }) {
  return (
    <div>
      <h3 className="flex items-baseline justify-between gap-3 border-b border-ink pb-2">
        <span className="font-serif text-xl">{title}</span>
        <span className="text-[11px] tracking-[0.14em] text-brass uppercase">
          {up == null ? "Sem maioria" : up ? "Acelerando" : "Desacelerando"}
        </span>
      </h3>
      <ul>
        {markers.map((marker) => (
          <li key={marker.id} className="flex items-baseline justify-between gap-4 border-b border-rule py-3">
            <div>
              <p className="text-sm">{marker.label}</p>
              <p className="text-xs leading-5 text-ink-soft">{marker.basis}</p>
            </div>
            <div className="shrink-0 text-right">
              <p className="font-serif text-xl leading-none">{marker.now}</p>
              <p className="mt-1 text-xs text-ink-soft">
                {marker.up ? "acelera" : "desacelera"} · antes {marker.before}
              </p>
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}

function QuadrantCard({ item }: { item: QuadrantInfo }) {
  return (
    <>
      <h3 className="font-serif text-xl">
        {item.code} · {item.title}
      </h3>
      <p className="mt-1 text-sm leading-6">{PUBLIC ? item.mood : `${item.mood}. ${item.allocation}`}</p>
      {PUBLIC ? null : (
        <>
          <p className="mt-1 text-sm leading-6">
            Tetos: S&P {item.caps.spx}% · ouro {item.caps.ouro}% · bitcoin {item.caps.btc}% · caixa {item.caps.caixa}%
          </p>
          <p className="mt-1 text-xs leading-5 text-ink-soft">
            Histórico, mês seguinte: S&P {signed(item.history.spx)}, negativo em {item.history.spxNegative}% de{" "}
            {item.history.months} meses; ouro {signed(item.history.ouro)}.
          </p>
        </>
      )}
    </>
  )
}

function RegimeSection({ regime }: { regime: Regime }) {
  const info = quadrantInfo(regime.quadrant)
  return (
    <section id="regime" className="mt-14 scroll-mt-6">
      <header className="mb-3 flex flex-wrap items-baseline justify-between gap-3 border-b-2 border-ink pb-2">
        <h2 className="font-serif text-3xl">Crescimento e inflação</h2>
        <span className="text-[11px] tracking-[0.16em] text-brass uppercase">
          {info ? `${info.code} · ${info.title}` : "Sem leitura"}
        </span>
      </header>
      <p className="max-w-3xl text-sm leading-6 text-ink-soft">
        O que importa é a direção, não o nível. Cada lado tem três marcadores dos Estados Unidos, e a maioria decide.
      </p>
      <div className="mt-6 grid gap-8 lg:grid-cols-2">
        <MarkerTable title="Crescimento" markers={regime.markers.filter((m) => m.axis === "growth")} up={regime.growthUp} />
        <MarkerTable title="Inflação" markers={regime.markers.filter((m) => m.axis === "inflation")} up={regime.inflationUp} />
      </div>

      {info ? (
        <div className="mt-8 border-t-2 border-brass pt-3">
          <QuadrantCard item={info} />
        </div>
      ) : null}
      <details className="mt-6 border-t border-rule pt-3">
        <summary className="cursor-pointer py-1 text-sm">{PUBLIC ? "Ver os outros quadrantes" : "Ver os outros quadrantes e o histórico"}</summary>
        <ul className="mt-4 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {QUADRANTS.filter((item) => item.id !== regime.quadrant).map((item) => (
            <li key={item.id} className="border-t border-rule pt-3">
              <QuadrantCard item={item} />
            </li>
          ))}
        </ul>
        {PUBLIC ? null : (
          <p className="mt-6 max-w-3xl text-xs leading-5 text-ink-soft">
            Médias de set/2004 a dez/2026, com dados econômicos revisados. No Q4 o histórico contraria o guia: a bolsa subiu em
            média, e zerar o risco nos dois quadrantes de risk-off rendeu 6,7% ao ano, contra 10,6% com estes tetos e 12,7% do
            60/30/10 fixo. Passado não garante futuro.
          </p>
        )}
      </details>
    </section>
  )
}

const LEAN: Record<Lean, { label: string; tone: string }> = {
  1: { label: "A favor", tone: "text-[#1f6b47]" },
  0: { label: "Neutro", tone: "text-ink-soft" },
  [-1]: { label: "Contra", tone: "text-[#a32a2a]" },
}

function LiquiditySection({ liquidity }: { liquidity: Liquidity }) {
  return (
    <section id="liquidez" className="mt-14 scroll-mt-6">
      <header className="mb-3 flex flex-wrap items-baseline justify-between gap-3 border-b-2 border-ink pb-2">
        <h2 className="font-serif text-3xl">Liquidez e encanamento</h2>
        <span className="text-[11px] tracking-[0.16em] text-brass uppercase">
          {liquidity.wind ? WIND_LABEL[liquidity.wind] : "Sem leitura"}
        </span>
      </header>
      <p className="max-w-3xl text-sm leading-6 text-ink-soft">
        O vento só é a favor ou contra quando DXY e MOVE apontam para o mesmo lado. No histórico, essa dupla não antecipou a
        direção do S&P no mês seguinte: use como contexto.
      </p>
      {liquidity.gauges.length === 0 ? (
        <p className="mt-6 text-sm text-ink-soft">Os termômetros não chegaram nesta leitura.</p>
      ) : (
        <ul className="mt-6 grid gap-x-6 gap-y-5 sm:grid-cols-2 lg:grid-cols-3">
          {liquidity.gauges.map((gauge) => (
            <li key={gauge.id} className="border-t border-rule pt-3">
              <p className="flex items-baseline justify-between gap-3 text-[11px] tracking-[0.12em] uppercase">
                <span className="text-brass">{gauge.label}</span>
                <span className={LEAN[gauge.lean].tone}>{LEAN[gauge.lean].label}</span>
              </p>
              <p className="mt-2 font-serif text-2xl leading-none">{gauge.value}</p>
              <p className="mt-2 text-sm">{gauge.reading}</p>
              <p className="mt-1 text-xs leading-5 text-ink-soft">{gauge.meaning}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function Checklist({ regime, liquidity }: { regime: Regime; liquidity: Liquidity }) {
  const gauge = (id: string) => liquidity.gauges.find((item) => item.id === id)
  const info = quadrantInfo(regime.quadrant)
  const read = (id: string) => {
    const item = gauge(id)
    return item ? `${item.value}, ${item.reading}` : "Sem leitura"
  }
  const wind =
    liquidity.wind === "favor"
      ? "Manter ou ampliar risco, dentro dos tetos."
      : liquidity.wind === "contra"
        ? "Reduzir o que oscila mais; migrar para T-bills ou caixa em dólar."
        : liquidity.wind === "misto"
          ? "Sinais divergentes: nenhuma mudança pelo guia."
          : "Sem leitura."
  const friction = gauge("sofr")?.lean === -1 || gauge("srf")?.lean === -1
  const rows = [
    { step: "DXY + MOVE", now: `DXY ${gauge("dxy")?.reading ?? "sem leitura"}; MOVE ${gauge("move")?.reading ?? "sem leitura"}`, action: wind },
    { step: "Conta do Tesouro", now: read("tga"), action: gauge("tga")?.meaning ?? "Sem leitura." },
    {
      step: "SOFR e SRF",
      now: `Spread ${gauge("sofr")?.value ?? "sem leitura"}; SRF ${gauge("srf")?.value ?? "sem leitura"}`,
      action: friction ? "Alerta de atrito: rever posições alavancadas." : gauge("sofr") && gauge("srf") ? "Sem alerta." : "Leitura incompleta.",
    },
    {
      step: "Quadrante macro",
      now: info ? `${info.code} · ${info.title}` : "Sem leitura",
      action: info
        ? `Tetos: S&P ${info.caps.spx}%, ouro ${info.caps.ouro}%, bitcoin ${info.caps.btc}%, caixa ${info.caps.caixa}%.`
        : "Sem maioria nos marcadores: manter os tetos anteriores.",
    },
  ]
  return (
    <details className="mt-8 border-t border-rule pt-3">
      <summary className="cursor-pointer py-1 text-sm">Checklist da semana</summary>
      <ol>
        {rows.map((row, index) => (
          <li key={row.step} className="grid gap-x-6 gap-y-1 border-b border-rule py-4 sm:grid-cols-[12rem_1fr_1fr]">
            <p className="font-serif text-lg leading-6">
              {index + 1}. {row.step}
            </p>
            <p className="text-sm leading-6 text-ink-soft">{row.now}</p>
            <p className="text-sm leading-6">{row.action}</p>
          </li>
        ))}
      </ol>
    </details>
  )
}

function Calendar({ agenda }: { agenda: AgendaItem[] }) {
  const groups = groupAgenda(agenda)
  const high = agenda.filter((item) => item.impact === "high").length
  const medium = agenda.filter((item) => item.impact === "medium").length
  return (
    <section id="calendario" className="mt-14 scroll-mt-6">
      <header className="mb-3 flex flex-wrap items-baseline justify-between gap-3 border-b-2 border-ink pb-2">
        <h2 className="font-serif text-3xl">Calendário econômico</h2>
        <span className="text-[11px] tracking-[0.16em] text-ink-soft uppercase">Semana · Fortaleza</span>
      </header>
      <p className="max-w-3xl text-sm leading-6 text-ink-soft">
        O que move a semana, em alto e médio impacto, no horário de Fortaleza. No Brasil, entram Copom e, até{" "}
        {LAST_IBGE_DATE.split("-").reverse().join("/")}, a inflação do IBGE.
      </p>
      {agenda.length === 0 ? (
        <p className="mt-6 text-sm text-ink-soft">
          O calendário público ainda não trouxe dados de alto ou médio impacto para esta semana.
        </p>
      ) : (
        <div className="mt-8 space-y-8">
          <p className="text-[11px] tracking-[0.14em] text-ink-soft uppercase">
            {high} alto · {medium} médio
          </p>
          {groups.map((group) => (
            <div key={group.day}>
              <h3 className="border-b border-rule pb-2 font-serif text-2xl">{group.day}</h3>
              <ol className="divide-y divide-rule border-b border-rule">
                {group.items.map((item) => (
                  <li
                    key={item.id}
                    className={`grid gap-2 py-4 sm:grid-cols-[7.5rem_9rem_minmax(0,1fr)_4rem] sm:items-baseline sm:gap-4 ${
                      item.past ? "opacity-70" : ""
                    }`}
                  >
                    <time dateTime={item.at} className="text-sm">
                      {item.timeLabel}
                    </time>
                    <p className="text-[11px] tracking-[0.14em] text-brass uppercase">{item.country}</p>
                    <div className="min-w-0">
                      <p className="font-serif text-lg leading-snug">{item.title}</p>
                      {item.detail ? <p className="mt-1 text-xs text-ink-soft">{item.detail}</p> : null}
                    </div>
                    <p className="text-[11px] tracking-[0.14em] text-ink-soft uppercase sm:text-right">
                      {impactLabel(item.impact)}
                    </p>
                  </li>
                ))}
              </ol>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}

export function Paper({ edition }: { edition: Edition }) {
  const number = editionNumber(edition.generatedAt)
  return (
    <div className="min-h-screen max-w-full overflow-x-clip bg-paper text-ink">
      <a
        href="#hoje"
        className="sr-only focus:not-sr-only focus:absolute focus:top-3 focus:left-3 focus:z-10 focus:bg-ink focus:px-3 focus:py-2 focus:text-paper"
      >
        Ir para o conteúdo
      </a>
      <header className="border-b border-ink bg-paper">
        <div className="mx-auto max-w-6xl px-4 py-5 md:px-8">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-[11px] tracking-[0.28em] text-brass uppercase">Morning call</p>
              <h1 className="font-serif text-6xl leading-none tracking-tight sm:text-7xl">Farol</h1>
              <p className="mt-2 max-w-md text-sm text-ink-soft">
                O que importa no dia, em macro, geopolítica e mercados. Horário de Fortaleza.
              </p>
            </div>
            <div className="sm:text-right">
              <p className="font-serif text-xl italic">Edição nº {number}</p>
              <p className="text-sm">{longDate(edition.generatedAt)}</p>
              <p className="text-xs text-ink-soft">Fechada às {clock(edition.generatedAt)}</p>
            </div>
          </div>
          <div className="mt-4 flex flex-col gap-3 border-t border-ink pt-3 sm:flex-row sm:items-center sm:justify-between">
            <nav aria-label="Seções" className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] tracking-[0.16em] uppercase">
              <a href="#hoje" className="py-2 hover:text-brass">Hoje</a>
              <a href="#eventos" className="py-2 hover:text-brass">Eventos</a>
              <a href="#brasil" className="py-2 hover:text-brass">Brasil</a>
              <a href="#noticias" className="py-2 hover:text-brass">Notícias</a>
              <a href="#regime" className="py-2 hover:text-brass">Regime</a>
              <a href="#liquidez" className="py-2 hover:text-brass">Liquidez</a>
              <a href="#calendario" className="py-2 hover:text-brass">Calendário</a>
              <a href="#placar" className="py-2 hover:text-brass">Placar</a>
            </nav>
            {PUBLIC ? null : <RefreshButton />}
          </div>
        </div>
      </header>

      <div className="overflow-x-clip bg-ink text-[#f6f1e7]">
        <div className="mx-auto min-w-0 max-w-6xl">
          {edition.quotes.length === 0 ? (
            <p className="px-4 py-4 text-sm text-[#cfc6b8] md:px-8">As cotações não chegaram nesta leitura.</p>
          ) : (
            <ul className="flex w-full min-w-0 contain-paint gap-6 overflow-x-auto overflow-y-hidden px-4 py-4 md:px-8">
              {edition.quotes.map((quote) => (
                <li key={quote.id} className="flex min-w-max items-center gap-3">
                  <div>
                    <p className="text-[10px] tracking-[0.16em] text-[#cfc6b8] uppercase">{quote.label}</p>
                    <p className="mt-1 font-serif text-[1.35rem] leading-none whitespace-nowrap">{quoteText(quote)}</p>
                    <p className={`mt-1 text-xs ${tone(quote.changePct)}`}>
                      <span className="sr-only">{quote.changePct >= 0 ? "alta de" : "queda de"}</span>
                      {quote.changeText} {sessionNote(quote, edition.generatedAt)}
                    </p>
                  </div>
                  <Spark values={quote.spark} positive={(quote.spark.at(-1) ?? 0) >= (quote.spark[0] ?? 0)} />
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <main className="mx-auto max-w-6xl px-4 py-8 md:px-8 md:py-12">
        {edition.warnings.length > 0 ? (
          <p className="mb-8 border border-rule bg-paper px-4 py-3 text-sm text-ink-soft">
            Nesta edição não chegou: {edition.warnings.join(", ")}. O restante está atualizado.
          </p>
        ) : null}

        <VerdictSection edition={edition} />

        <EventsSection events={edition.events} scenarios={edition.scenarios} />

        <section id="brasil" className="mt-14 scroll-mt-6">
          <h2 className="border-b-2 border-ink pb-2 font-serif text-3xl">Brasil</h2>
          <div className="mt-4 max-w-3xl space-y-2">
            {edition.brazil.map((paragraph) => (
              <p key={paragraph} className="font-serif text-[1.35rem] leading-8">
                {paragraph}
              </p>
            ))}
          </div>
          <div className="mt-6 grid gap-x-10 sm:grid-cols-2 lg:grid-cols-4">
            {GROUPS.map((group) => (
              <StatGroup key={group} title={group} items={edition.stats.filter((stat) => stat.group === group)} />
            ))}
          </div>
          {edition.stats.length === 0 ? (
            <p className="py-4 text-sm text-ink-soft">Os números oficiais não chegaram nesta leitura.</p>
          ) : null}
        </section>

        <section id="noticias" className="mt-14 scroll-mt-6">
          <h2 className="border-b-2 border-ink pb-2 font-serif text-3xl">Notícias e por que importam</h2>
          <div className="mt-6 grid gap-10 lg:grid-cols-3">
            {DESKS.map((desk) => (
              <div key={desk.id}>
                <h3 className="mb-4 border-b border-rule pb-2 text-sm text-brass">{desk.title}</h3>
                {edition.desks[desk.id].length === 0 ? (
                  <p className="text-sm text-ink-soft">{desk.empty}</p>
                ) : (
                  <StoryList stories={edition.desks[desk.id]} nowIso={edition.generatedAt} />
                )}
              </div>
            ))}
          </div>
        </section>

        <RegimeSection regime={edition.regime} />

        <LiquiditySection liquidity={edition.liquidity} />

        {PUBLIC ? null : <Checklist regime={edition.regime} liquidity={edition.liquidity} />}

        <Calendar agenda={edition.agenda} />

        <Scoreboard score={edition.score} />
      </main>

      <footer className="border-t border-ink">
        <div className="mx-auto max-w-6xl space-y-3 px-4 py-8 text-xs leading-5 text-ink-soft md:px-8">
          <p>
            Fontes públicas: Yahoo Finance, Banco Central, FRED, IBGE, g1, Agência Brasil, InfoMoney, BBC Brasil e o calendário da
            semana. O Farol classifica o ambiente e não prevê o fechamento. Não é recomendação de investimento. Resultados
            passados, quando mencionados, não garantem resultados futuros.
          </p>
        </div>
      </footer>
    </div>
  )
}
