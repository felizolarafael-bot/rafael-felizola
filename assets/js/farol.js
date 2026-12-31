// Farol (23/12/2026, no lugar do Calendário econômico): o dia está risk-on ou risk-off, com os motivos,
// os marcadores de inflação, crescimento e liquidez dos EUA, o quadrante macro, o checklist e a agenda.
// Mesma conta da página "Farol" do Rafael no Claude. Os dados vêm de data/farol.json (gerado no PC dele por
// scripts/gerar_farol.py com Yahoo Finance e FRED) ou do ramo farol-dados (GitHub Actions), e a agenda de
// data/agenda-eua.json. SITE-031 (31/12/2026): português e inglês; troca junto com o botão PT/EN do site.
(function () {
  "use strict";
  var root = document.getElementById("farol-root");
  if (!root) return;
  var SRC = {};   // fonte de cada marcador (series_src do farol.json): BLS, Tesouro dos EUA, Fed de NY ou FRED
  var EN = (document.documentElement.lang || "pt").indexOf("en") === 0;   // SITE-031: idioma da página; revisto a cada desenho
  function T(pt, en) { return EN ? en : pt; }
  // nomes de fontes vêm em português do farol.json; no inglês, traduz
  function fontes(t) { return EN ? String(t).replace(/Tesouro dos EUA/g, "US Treasury").replace(/Fed de NY/g, "New York Fed").replace(/ \(oficiais\)/g, " (official)").replace(/, com atraso/g, ", delayed").replace(/ e /g, " and ") : t; }
  function fonte(id) { return SRC[id] ? T(" Fonte: ", " Source: ") + fontes(SRC[id]) + "." : ""; }

  var BLOCKS, QUADS;
  function textos() {   // refeitos a cada desenho, no idioma da página
    BLOCKS = [
      [T("Bolsa dos EUA", "US stocks"), [["es", T("S&P futuro", "S&P futures"), .25, 1], ["nq", T("Nasdaq futuro", "Nasdaq futures"), .4, 1], ["vix", "VIX", 3, -1]]],
      [T("Outras bolsas", "Other stock markets"), [["sx5e", T("Europa", "Europe"), .4, 1], ["n225", T("Japão", "Japan"), .5, 1], ["hsi", "Hong Kong", .6, 1]]],
      ["Commodities", [["brent", "Brent", .8, 1], ["cobre", T("Cobre", "Copper"), .6, 1]]],
      [T("Proteção", "Safe havens"), [["ouro", T("Ouro", "Gold"), .5, -1], ["dxy", "DXY", .25, -1], ["jpy", T("Dólar/iene", "Dollar/yen"), .4, 1], ["chf", T("Dólar/franco", "Dollar/franc"), .4, 1]]],
      [T("Cripto", "Crypto"), [["btc", "Bitcoin", 1, 1]]]];
    var alto = T("S&P 60%, ouro 30%, bitcoin 10%", "S&P 60%, gold 30%, bitcoin 10%"), baixo = T("S&P 30%, ouro 30%, bitcoin 5%, caixa 35%", "S&P 30%, gold 30%, bitcoin 5%, cash 35%");
    QUADS = [["Q1", "Goldilocks", true, false, T("Cresce mais, inflação cede. O guia pede risco máximo.", "Growth up, inflation easing. The guide calls for maximum risk."), alto],
      ["Q2", T("Reflação", "Reflation"), true, true, T("Cresce mais, inflação sobe. Cíclicas, energia e commodities.", "Growth up, inflation rising. Cyclicals, energy and commodities."), alto],
      ["Q3", T("Estagflação", "Stagflation"), false, true, T("Cresce menos, inflação sobe. Ouro e títulos curtos.", "Growth down, inflation rising. Gold and short-term bonds."), baixo],
      ["Q4", T("Deflação", "Deflation"), false, false, T("Cresce menos, inflação cede. Títulos curtos e caixa em dólar.", "Growth down, inflation easing. Short-term bonds and cash in dollars."), baixo]];
  }

  function num(v, d) { if (d === undefined) d = 2; return v.toLocaleString(EN ? "en-US" : "pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d }); }
  function pct(v) { return (v < 0 ? "−" : "+") + num(Math.abs(v)) + "%"; }
  function el(tag, text, cls) { var e = document.createElement(tag); if (text) e.textContent = text; if (cls) e.className = cls; return e; }
  function $(id) { return root.querySelector("#fa-" + id); }
  function fill(id, kids) { var b = $(id); while (b.firstChild) b.removeChild(b.firstChild); kids.forEach(function (k) { b.appendChild(k); }); }

  // --- marcadores macro (igual ao Farol do Claude) ---
  function shift(m, d) { var p = m.split("-").map(Number), t = p[0] * 12 + p[1] - 1 + d; return Math.floor(t / 12) + "-" + String(t % 12 + 1).padStart(2, "0"); }
  function monthly(b) {
    var g = {};
    b.t.forEach(function (t, i) { var k = new Date(t * 1000).toISOString().slice(0, 7); (g[k] = g[k] || []).push(b.c[i]); });
    var o = {}; Object.keys(g).forEach(function (k) { o[k] = g[k].reduce(function (a, x) { return a + x; }, 0) / g[k].length; }); return o;
  }
  function macroOf(series) {
    function at(s, m) { for (var i = 0; i < 3; i++) { var v = s[shift(m, -i)]; if (v != null) return v; } throw Error("no data"); }
    function yoy(s, m) { return (at(s, m) / at(s, shift(m, -12)) - 1) * 100; }
    function mean(s, m, n) { var t = 0; for (var i = 0; i < n; i++) t += at(s, shift(m, -i)); return t / n; }
    var p2 = function (v) { return num(v) + "%"; };
    function year(s, l) { return [yoy(s, l), yoy(s, shift(l, -6)), p2]; }
    var a12 = T("em 12 meses; há seis meses era", "over 12 months; six months ago it was");
    var spec = [
      ["CPIAUCNS", "inf", T("CPI cheio", "Headline CPI"), a12, year, T("É a inflação que o consumidor sente, com alimentos e energia. Por isso oscila mais.", "The inflation consumers feel, including food and energy. That is why it swings more.")],
      ["CPILFENS", "inf", T("Núcleo do CPI", "Core CPI"), a12, year, T("Tira alimentos e energia e mostra a tendência. É o que mais pesa na decisão de juros do Fed.", "Strips out food and energy to show the trend. It weighs the most in the Fed's rate decisions.")],
      ["T10YIE", "inf", T("Inflação implícita de 10 anos", "10-year breakeven inflation"), T("na média do mês; há seis meses era", "monthly average; six months ago it was"), function (s, l) { return [at(s, l), at(s, shift(l, -6)), p2]; }, T("É a inflação que o mercado de títulos embute no preço. Olha para a frente, enquanto o CPI olha para trás.", "The inflation the bond market prices in. It looks ahead, while CPI looks back.")],
      ["INDPRO", "gro", T("Produção industrial", "Industrial production"), a12, year, T("Mede fábricas, minas e energia, a parte da economia que mais sente o ciclo.", "Measures factories, mines and utilities, the part of the economy that feels the cycle most.")],
      ["PAYEMS", "gro", T("Emprego (payroll)", "Jobs (payrolls)"), T("ao ano nos últimos 3 meses; em 12 meses é", "annualized over the last 3 months; over 12 months it is"), function (s, l) { return [(Math.pow(at(s, l) / at(s, shift(l, -3)), 4) - 1) * 100, yoy(s, l), p2]; }, T("Se o ritmo recente supera o de 12 meses, a contratação está acelerando. Costuma reagir com atraso.", "If the recent pace beats the 12-month pace, hiring is speeding up. It tends to react late.")],
      ["ICSA", "gro", T("Pedidos de seguro-desemprego", "Jobless claims"), T("na média de 3 meses; em 12 meses é", "3-month average; over 12 months it is"), function (s, l) { return [mean(s, l, 3), mean(s, l, 12), function (v) { return EN ? num(v / 1000, 0) + "K" : num(v / 1000, 0) + " mil"; }]; }, T("Sai toda semana e é o alerta mais rápido do emprego. Aqui, menos pedidos quer dizer mais crescimento.", "Released every week, it is the fastest warning on jobs. Here, fewer claims means more growth.")]];
    var marks = [];
    spec.forEach(function (x) {
      try {
        if (!series[x[0]]) return;
        var s = monthly(series[x[0]]), last = Object.keys(s).sort().slice(-1)[0], r = x[4](s, last);
        var up = x[0] === "ICSA" ? r[0] < r[1] : r[0] > r[1];
        marks.push({ axis: x[1], name: x[2], why: x[5], up: up, text: r[2](r[0]) + " " + x[3] + " " + r[2](r[1]), ref: last.split("-").reverse().join("/"), src: fonte(x[0]) });
      } catch (e) { /* marcador sem dado fica de fora */ }
    });
    function maj(a) { var v = marks.filter(function (m) { return m.axis === a; }), u = v.filter(function (m) { return m.up; }).length; return u >= 2 ? true : v.length - u >= 2 ? false : null; }
    var inf = maj("inf"), gro = maj("gro");
    return { marks: marks, inf: inf, gro: gro, quad: inf === null || gro === null ? null : QUADS.filter(function (q) { return q[2] === gro && q[3] === inf; })[0] };
  }
  function plumbing(data, series) {
    var out = [];
    function last(id, n) { n = n || 1; var b = series[id]; return b && b.c.length >= n ? b.c[b.c.length - n] : null; }
    function mk(id, name, limit, why) {
      var q = data[id], v = q && q.m1; if (!isFinite(v)) return;
      out.push({ name: name, lean: v >= limit ? -1 : v <= -limit ? 1 : 0, text: num(q.last) + ", " + pct(v) + T(" no mês", " this month"), why: why });
    }
    mk("dxy", T("DXY (dólar)", "DXY (dollar)"), .8, T("O dólar financia o mundo. Quando sobe, a dívida em dólar pesa mais e a liquidez aperta.", "The dollar funds the world. When it rises, dollar debt weighs more and liquidity tightens."));
    mk("move", T("MOVE (volatilidade dos Treasuries)", "MOVE (Treasury volatility)"), 5, T("Treasury é a garantia dos empréstimos. Se oscila demais, vale menos como garantia e o crédito encolhe.", "Treasuries are the collateral behind lending. If they swing too much, they are worth less as collateral and credit shrinks."));
    var a = last("WDTGAL"), b = last("WDTGAL", 5);
    if (a != null && b != null) { var c = (a - b) / 1e9; out.push({ name: T("TGA (conta do Tesouro)", "TGA (Treasury account)"), lean: c >= 50 ? -1 : c <= -50 ? 1 : 0, text: EN ? "US$ " + num(a / 1e9, 0) + "B, " + (c < 0 ? "−" : "+") + num(Math.abs(c), 0) + "B over 4 weeks" : "US$ " + num(a / 1e9, 0) + " bi, " + (c < 0 ? "−" : "+") + num(Math.abs(c), 0) + " bi em 4 semanas", src: fonte("WDTGAL"), why: T("Quando o Tesouro enche o caixa, tira dinheiro do sistema. Quando gasta, devolve.", "When the Treasury builds up cash, it drains money from the system. When it spends, it puts it back.") }); }
    var S = series.SOFR, E = series.EFFR;
    if (S && E) {
      var m = {}; E.t.forEach(function (t, i) { m[t] = E.c[i]; });
      for (var i = S.t.length - 1; i >= 0; i--) if (m[S.t[i]] != null) {
        var x = Math.round((S.c[i] - m[S.t[i]]) * 100);
        out.push({ name: T("SOFR menos Fed Funds", "SOFR minus Fed Funds"), friction: x >= 5, lean: x >= 5 ? -1 : 0, text: (x < 0 ? "−" : "") + Math.abs(x) + T(" pontos-base; alerta a partir de 5", " basis points; alert from 5"), src: fonte("SOFR"), why: T("Compara o custo do dinheiro com garantia e sem garantia. Se o SOFR abre para cima, falta caixa no repo.", "Compares the cost of secured and unsecured money. If SOFR moves above, cash is short in repo.") });
        break;
      }
    }
    var r = last("RPONTTLD");
    if (r != null) out.push({ name: T("SRF (repo do Fed)", "SRF (Fed repo)"), friction: r >= 1e10, lean: r >= 1e10 ? -1 : 0, text: "US$ " + num(r / 1e9, r >= 1e10 ? 0 : 1) + T(" bi; alerta a partir de 10 bi", "B; alert from 10B"), src: fonte("RPONTTLD"), why: T("É a válvula de emergência. Banco que recorre a ela não achou dinheiro no mercado.", "It is the emergency valve. A bank that taps it could not find money in the market.") });
    var M = series.M2SL;
    if (M && M.c.length >= 13) { var f = (M.c[M.c.length - 1] / M.c[M.c.length - 13] - 1) * 100; out.push({ name: T("M2 (dinheiro em circulação)", "M2 (money supply)"), note: true, lean: 0, text: pct(f) + T(" em 12 meses", " over 12 months"), src: fonte("M2SL"), why: T("É o pano de fundo da liquidez. Sai com atraso, então serve de contexto e não vota.", "It is the liquidity backdrop. It comes out late, so it gives context and does not vote.") }); }
    return out;
  }

  function compute(data, now, series) {
    var start = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) / 1000 - 4 * 3600;
    function live(id) { var q = data[id]; return q && isFinite(q.chg) && q.ts >= start ? q : null; }
    var favor = [], against = [], flat = [];
    var blocks = BLOCKS.map(function (b) {
      var items = [];
      b[1].forEach(function (g) { var q = live(g[0]); if (!q) return; items.push({ vote: Math.abs(q.chg) < g[2] ? 0 : Math.sign(q.chg * g[3]), text: g[1] + " " + pct(q.chg) }); });
      if (!items.length) return null;
      var vote = Math.sign(items.reduce(function (s, i) { return s + i.vote; }, 0));
      var text = b[0] + " (" + items.filter(function (i) { return !vote || i.vote === vote; }).map(function (i) { return i.text; }).join(", ") + ")";
      (vote > 0 ? favor : vote < 0 ? against : flat).push(text); return vote;
    });
    var read = blocks.filter(function (v) { return v !== null; }), up = read.filter(function (v) { return v > 0; }).length, down = read.filter(function (v) { return v < 0; }).length;
    var day = read.length < 3 ? null : up - down >= 2 ? 1 : up - down <= -2 ? -1 : 0;
    function lean(id, limit) { var v = data[id] && data[id].m1; return isFinite(v) ? (v >= limit ? -1 : v <= -limit ? 1 : 0) : null; }
    var d = lean("dxy", .8), m = lean("move", 5), liq = d === null || m === null ? null : d === m ? d : 0;
    function c(id) { var q = live(id); return q ? q.chg : undefined; }
    var vq = live("vix"), vix = vq ? vq.last : undefined;
    var es = c("es"), dxy = c("dxy"), gold = c("ouro"), btc = c("btc"), oil = c("brent");
    var triggers = [];
    if (vix > 20) triggers.push(T("VIX acima de 20", "VIX above 20"));
    if (es < -1 && dxy > 0 && gold > 0) triggers.push(T("S&P caindo mais de 1% com DXY e ouro subindo", "S&P down more than 1% with DXY and gold rising"));
    if (es <= -.25 && btc <= -1 && oil <= -.8) triggers.push(T("S&P, bitcoin e Brent caindo juntos", "S&P, bitcoin and Brent falling together"));
    var mac = macroOf(series), macro = mac.gro === null || mac.inf === null ? null : mac.gro ? 1 : -1;
    var votes = [macro, liq, day].filter(function (v) { return v !== null; }), sum = votes.reduce(function (a, b) { return a + b; }, 0);
    var call = triggers.length ? "Risk-off" : votes.length < 2 ? null : sum >= 2 ? "Risk-on" : sum === 1 ? "Risk-on fraco" : sum === 0 ? "Neutro" : sum === -1 ? "Risk-off fraco" : "Risk-off";
    return { call: call, mac: mac, macro: macro, gauges: plumbing(data, series), day: day, liq: liq, up: up, down: down, n: read.length, favor: favor, against: against, flat: flat, triggers: triggers, data: data };
  }

  function card(name, text, why, tag, cls) {
    var c = el("div", "", "fa-m"), h = el("div", "", "fa-mh");
    h.appendChild(el("b", name)); h.appendChild(el("span", tag, "fa-tag " + (cls || "")));
    c.appendChild(h); c.appendChild(el("div", text)); c.appendChild(el("p", why)); return c;
  }

  function render(r, agenda) {
    var d = r.data;
    var CALL = { "Risk-on": "Risk-on", "Risk-on fraco": "Weak risk-on", "Neutro": "Neutral", "Risk-off fraco": "Weak risk-off", "Risk-off": "Risk-off" };
    $("call").textContent = r.call ? (EN ? CALL[r.call] : r.call) : T("Sem leitura", "No reading");
    $("box").className = "fa-box" + (!r.call ? "" : r.call.indexOf("Risk-on") === 0 ? " on" : r.call.indexOf("Risk-off") === 0 ? " off" : "");
    var sl = T("sem leitura", "no reading"), af = T("a favor", "supportive"), ct = T("contra", "against");
    var M = { "1": af, "-1": ct };
    $("thesis").textContent = r.triggers.length ? T("Gatilho ligado: ", "Trigger on: ") + r.triggers.join("; ") + "." :
      T("Cenário dos EUA ", "US backdrop ") + (M[r.macro] || sl) + T("; liquidez ", "; liquidity ") + ({ "1": af, "-1": ct, "0": T("dividida", "split") }[r.liq] || sl) +
      T("; mercados do dia ", "; today's markets ") + ({ "1": af, "-1": ct, "0": T("sem direção", "no direction") }[r.day] || sl) + ".";
    function side(v) { return v === null ? T("Sem leitura", "No reading") : v > 0 ? T("A favor", "Supportive") : v < 0 ? T("Contra", "Against") : T("Dividido", "Split"); }
    function mv(id) { var v = d[id] && d[id].m1; return isFinite(v) ? pct(v) : T("sem dado", "no data"); }
    var ac = T("acelerando", "accelerating"), de = T("desacelerando", "slowing");
    fill("layers", [["Macro", side(r.macro), r.mac.quad ? r.mac.quad[0] + T(": crescimento ", ": growth ") + (r.mac.gro ? ac : de) + T(", inflação ", ", inflation ") + (r.mac.inf ? ac : de) : T("Faltam marcadores", "Missing indicators")],
      [T("Liquidez", "Liquidity"), side(r.liq), T("No mês: DXY ", "This month: DXY ") + mv("dxy") + ", MOVE " + mv("move")],
      [T("Dia", "Day"), side(r.day), r.n ? (EN ? r.up + " supportive, " + r.down + " against, " + (r.n - r.up - r.down) + " neutral" : r.up + " a favor, " + r.down + " contra, " + (r.n - r.up - r.down) + " sem lado") : T("Sem cotações de hoje ainda", "No quotes for today yet")]].map(function (row) {
      var tr = el("tr"); row.forEach(function (t, i) { var td = el("td", t); if (!i) td.className = "fa-k"; tr.appendChild(td); }); return tr; }));
    fill("reasons", [[T("Contra", "Against"), r.against], [T("A favor", "Supportive"), r.favor], [T("Sem lado", "Neutral"), r.flat]].map(function (x) {
      var p = el("p"); p.appendChild(el("b", x[0] + ": ")); p.appendChild(document.createTextNode(x[1].length ? x[1].join("; ") + "." : T("nenhum bloco.", "none."))); return p; }));
    function miss() { return el("p", T("Sem dado nesta atualização.", "No data in this update."), "fa-d"); }
    ["inf", "gro"].forEach(function (a) {
      var l = r.mac.marks.filter(function (m) { return m.axis === a; });
      fill(a, l.length ? l.map(function (m) { return card(m.name, m.text + T(". Dado de ", ". Data for ") + m.ref + "." + (m.src || ""), m.why, m.up ? T("Acelerando", "Accelerating") : T("Desacelerando", "Slowing"), m.up === (a === "gro") ? "on" : "off"); }) : [miss()]);
    });
    fill("quad", QUADS.map(function (q) { var c = el("div", "", q === r.mac.quad ? "now" : ""); c.appendChild(el("b", q[0] + " " + q[1])); c.appendChild(document.createTextNode(q[4])); return c; }));
    $("caps").textContent = r.mac.quad ? (EN ? "Now: " + r.mac.quad[0] + ". Farol caps: " + r.mac.quad[5] + ". In testing, the quadrant did not reliably predict the following month." : "Agora: " + r.mac.quad[0] + ". Tetos do Farol: " + r.mac.quad[5] + ". Nos testes, o quadrante não serviu para prever o mês seguinte com segurança.") : T("Sem maioria nos marcadores.", "No majority among the indicators.");
    fill("liq", r.gauges.length ? r.gauges.map(function (g) { return card(g.name, g.text + "." + (g.src || ""), g.why, g.note ? T("Contexto", "Context") : g.lean > 0 ? T("A favor", "Supportive") : g.lean < 0 ? T("Contra", "Against") : T("Neutro", "Neutral"), g.lean > 0 ? "on" : g.lean < 0 ? "off" : ""); }) : [miss()]);
    function g(n) { return r.gauges.filter(function (x) { return x.name.indexOf(n) === 0; })[0]; }
    var fr = [g("SOFR"), g("SRF")], tga = g("TGA");
    var sl2 = T("sem leitura.", "no reading.");
    fill("check", [
      [T("DXY e MOVE", "DXY and MOVE"), r.liq === null ? sl2 : r.liq > 0 ? T("os dois caem; o guia aceita manter ou ampliar risco, dentro dos tetos.", "both falling; the guide allows keeping or adding risk, within the caps.") : r.liq < 0 ? T("os dois sobem; o guia pede reduzir o que oscila mais.", "both rising; the guide calls for cutting what swings the most.") : T("não concordam; o guia não pede mudança.", "they disagree; the guide calls for no change.")],
      [T("Conta do Tesouro", "Treasury account"), !tga ? sl2 : tga.lean < 0 ? T("enchendo; tira dinheiro do sistema.", "filling up; drains money from the system.") : tga.lean > 0 ? T("esvaziando; põe dinheiro no sistema.", "emptying; puts money into the system.") : T("quase estável.", "nearly stable.")],
      [T("SOFR e SRF", "SOFR and SRF"), fr.some(function (x) { return x && x.friction; }) ? T("alerta de atrito; hora de rever posições alavancadas.", "friction alert; time to review leveraged positions.") : fr.every(Boolean) ? T("sem alerta.", "no alert.") : T("leitura incompleta.", "incomplete reading.")],
      [T("Quadrante", "Quadrant"), r.mac.quad ? r.mac.quad[0] + " " + r.mac.quad[1] + T("; tetos: ", "; caps: ") + r.mac.quad[5] + "." : T("sem maioria; manter os tetos anteriores.", "no majority; keep the previous caps.")]
    ].map(function (x) { var li = el("li"); li.appendChild(el("b", x[0] + ": ")); li.appendChild(document.createTextNode(x[1])); return li; }));
    var parts = [], ib = d.ibov, br = d.brl;
    if (ib && isFinite(ib.last)) parts.push("Ibovespa " + num(ib.last, 0) + " (" + pct(ib.chg) + ")");
    if (br && isFinite(br.last)) parts.push(T("dólar R$ ", "dollar R$ ") + num(br.last));
    $("br").textContent = parts.length ? parts.join(". ") + T(". Antes da abertura, são os números do último pregão.", ". Before the open, these are the last session's numbers.") : T("Sem dado.", "No data.");
    events(r.mac, agenda);
  }

  // Agenda: datas oficiais de data/agenda-eua.json (Fed, BLS, BEA, NYSE), com o que cada resultado sugere.
  var KIND = { cpi: [["Inflação ao consumidor (CPI)", "Consumer prices (CPI)"], "inf"], pce: [["PCE, a inflação que o Fed usa", "PCE, the Fed's inflation gauge"], "inf"], nfp: [["Payroll (emprego)", "Payrolls (jobs)"], "gro"], gdp: [["PIB", "GDP"], "gro"], fomc: [["Decisão de juros do Fed (FOMC)", "Fed rate decision (FOMC)"], "rate"] };
  var HOL = { newyear: ["Ano-Novo", "New Year's Day"], mlk: ["Martin Luther King Jr.", "Martin Luther King Jr. Day"], wash: ["Aniversário de Washington", "Washington's Birthday"], goodfri: ["Sexta-feira Santa", "Good Friday"], memorial: ["Memorial Day", "Memorial Day"], juneteenth: ["Juneteenth", "Juneteenth"], indep: ["Independência dos EUA", "Independence Day"], labor: ["Dia do Trabalho", "Labor Day"], thanks: ["Ação de Graças", "Thanksgiving"], xmas: ["Natal", "Christmas"], xmaseve: ["véspera de Natal", "Christmas Eve"] };
  function hol(h) { return HOL[h] ? " (" + T(HOL[h][0], HOL[h][1]) + ")" : ""; }
  function scenario(e, mac) {
    var k = KIND[e.k], lg = EN ? "en" : "pt", f = e.exp && e.exp[lg] ? e.exp[lg] : null;
    var up = f ? T("Acima de ", "Above ") + f : T("Acima do esperado", "Above expectations"), dn = f ? T("Abaixo de ", "Below ") + f : T("Abaixo do esperado", "Below expectations");
    function vs(now, dir) { return now === null ? "" : now === dir ? T(" e reforça a leitura atual", " and backs the current reading") : T(" e contraria a leitura atual", " and goes against the current reading"); }
    var X = { inf: [up + T(", pressiona os juros", ", pushes rates up") + vs(mac.inf, true) + ".", dn + T(", alivia os juros", ", eases rates") + vs(mac.inf, false) + "."],
      gro: [up + T(", mostra economia mais forte", ", shows a stronger economy") + vs(mac.gro, true) + ".", dn + T(", mais fraca", ", a weaker one") + vs(mac.gro, false) + "."],
      rate: [T("Juros acima do esperado: aperto maior, ruim para o risco.", "Rates above expectations: more tightening, bad for risk."), T("Abaixo: alívio, bom para o risco.", "Below: relief, good for risk.")] }[k[1]];
    return { name: T(k[0][0], k[0][1]), text: X.join(" ") };
  }
  function events(mac, agenda) {
    var now = Date.now(), FOR = -3 * 36e5;
    var LOC = EN ? "en-US" : "pt-BR";
    function day(t) { return new Date(t).toLocaleDateString(LOC, EN ? { timeZone: "America/Fortaleza", weekday: "long", month: "short", day: "numeric" } : { timeZone: "America/Fortaleza", weekday: "long", day: "2-digit", month: "2-digit" }); }
    function hour(t) { return new Date(t).toLocaleTimeString(LOC, EN ? { timeZone: "America/Fortaleza", hour: "numeric", minute: "2-digit" } : { timeZone: "America/Fortaleza", hour: "2-digit", minute: "2-digit" }); }
    var list = ((agenda && agenda.events) || []).map(function (e) { return { e: e, at: Date.parse(e.t) }; })
      .filter(function (x) { return isFinite(x.at) && x.at > now && (KIND[x.e.k] || x.e.k === "closed" || x.e.k === "early"); })
      .sort(function (a, b) { return a.at - b.at; }).slice(0, 8);
    // SITE-030: as 3 próximas datas ficam abertas; as demais vão para "Ver mais datas da agenda"
    var curta = [], mais = [], out = curta, lastD = "";
    list.forEach(function (x, i) {
      if (i === 3) { out = mais; lastD = ""; }
      var dd = day(x.at); if (dd !== lastD) { out.push(el("h4", dd.charAt(0).toUpperCase() + dd.slice(1))); lastD = dd; }
      var p = el("p"), e = x.e;
      if (KIND[e.k]) { var s = scenario(e, mac); p.appendChild(el("b", hour(x.at) + T(" EUA, ", " US, ") + s.name + ". ")); p.appendChild(document.createTextNode(s.text)); }
      else p.appendChild(el("b", e.k === "closed" ? T("Bolsa de Nova York fechada", "New York Stock Exchange closed") + hol(e.h) + "." : T("Pregão reduzido em Nova York", "Early close in New York") + hol(e.h) + T(": ações até ", ": stocks until ") + hour(x.at) + "."));
      out.push(p);
    });
    fill("events", curta.length ? curta : [el("p", T("Sem datas guardadas para os próximos dias.", "No dates stored for the coming days."), "fa-d")]);
    if ($("events-mais")) { fill("events-mais", mais); $("events-mais-box").hidden = !mais.length; }
  }

  var data = null, agenda = null;
  function draw() {
    if (!data) return;
    EN = (document.documentElement.lang || "pt").indexOf("en") === 0;
    root.setAttribute("lang", EN ? "en" : "pt-BR");
    textos();
    SRC = data.series_src || {};
    var r = compute(data.quotes || {}, new Date(), data.series || {});
    render(r, agenda);
    // SITE-023: data e hora ficam no selo do título; aqui só as fontes
    $("status").textContent = T("Cotações: ", "Quotes: ") + fontes((data.sources && data.sources.quotes) || "Yahoo Finance") + T(". Marcadores: ", ". Indicators: ") + fontes((data.sources && data.sources.series) || "FRED") + ".";
    root.classList.add("ready");
  }
  fetch("data/agenda-eua.json?t=" + Date.now(), { cache: "no-store" }).then(function (r) { return r.ok ? r.json() : null; })
    .then(function (j) { agenda = j; draw(); }).catch(function () {});
  // Duas fontes (23/12/2026): o ramo farol-dados, que o GitHub Actions atualiza sozinho (.github/workflows/farol.yml),
  // e o data/farol.json do site, que o PC do Rafael publica. Vale a mais recente; se uma faltar, usa a outra.
  var RAMO = "https://raw.githubusercontent.com/felizolarafael-bot/rafael-felizola/farol-dados/farol.json";
  var pend = 2, falhou = 0, vistos = [];
  // SITE-026: se o arquivo mais novo vier sem algum marcador, ele é completado com o do outro arquivo.
  function junta(l) {
    var j = Object.assign({}, l[0]);
    j.series = Object.assign({}, l[0].series); j.series_src = Object.assign({}, l[0].series_src);
    l.slice(1).forEach(function (o) {
      Object.keys(o.series || {}).forEach(function (k) {
        if (j.series[k]) return;
        j.series[k] = o.series[k];
        if (o.series_src && o.series_src[k]) j.series_src[k] = o.series_src[k];
      });
    });
    return j;
  }
  function pega(url) {
    fetch(url, { cache: "no-store" })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (j) {
        if (!j || !j.quotes) return;
        vistos.push(j);
        vistos.sort(function (a, b) { return Date.parse(b.generated_at) - Date.parse(a.generated_at); });
        data = junta(vistos); draw();
      })
      .catch(function () { falhou++; })
      .then(function () { if (--pend === 0 && !data) $("status").textContent = T("Dados do Farol indisponíveis no momento.", "Farol data is unavailable right now."); });
  }
  document.addEventListener("langchange", draw);   // SITE-031: redesenha no idioma escolhido
  pega("data/farol.json?t=" + Date.now());
  pega(RAMO + "?t=" + Date.now());
})();
