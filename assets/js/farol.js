// Farol (23/12/2026, no lugar do Calendário econômico): o dia está risk-on ou risk-off, com os motivos,
// os marcadores de inflação, crescimento e liquidez dos EUA, o quadrante macro, o checklist e a agenda.
// Mesma conta da página "Farol" do Rafael no Claude. Os dados vêm de data/farol.json (gerado no PC dele por
// scripts/gerar_farol.py com Yahoo Finance e FRED) ou do ramo farol-dados (GitHub Actions), e a agenda de
// data/agenda-eua.json. Texto só em português.
(function () {
  "use strict";
  var root = document.getElementById("farol-root");
  if (!root) return;
  var SRC = {};   // fonte de cada marcador (series_src do farol.json): BLS, Tesouro dos EUA, Fed de NY ou FRED
  function fonte(id) { return SRC[id] ? " Fonte: " + SRC[id] + "." : ""; }

  var BLOCKS = [
    ["Bolsa dos EUA", [["es", "S&P futuro", .25, 1], ["nq", "Nasdaq futuro", .4, 1], ["vix", "VIX", 3, -1]]],
    ["Outras bolsas", [["sx5e", "Europa", .4, 1], ["n225", "Japão", .5, 1], ["hsi", "Hong Kong", .6, 1]]],
    ["Commodities", [["brent", "Brent", .8, 1], ["cobre", "Cobre", .6, 1]]],
    ["Proteção", [["ouro", "Ouro", .5, -1], ["dxy", "DXY", .25, -1], ["jpy", "Dólar/iene", .4, 1], ["chf", "Dólar/franco", .4, 1]]],
    ["Cripto", [["btc", "Bitcoin", 1, 1]]]];
  var QUADS = [["Q1", "Goldilocks", true, false, "Cresce mais, inflação cede. O guia pede risco máximo.", "S&P 60%, ouro 30%, bitcoin 10%"],
    ["Q2", "Reflação", true, true, "Cresce mais, inflação sobe. Cíclicas, energia e commodities.", "S&P 60%, ouro 30%, bitcoin 10%"],
    ["Q3", "Estagflação", false, true, "Cresce menos, inflação sobe. Ouro e títulos curtos.", "S&P 30%, ouro 30%, bitcoin 5%, caixa 35%"],
    ["Q4", "Deflação", false, false, "Cresce menos, inflação cede. Títulos curtos e caixa em dólar.", "S&P 30%, ouro 30%, bitcoin 5%, caixa 35%"]];

  function num(v, d) { if (d === undefined) d = 2; return v.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d }); }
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
    function at(s, m) { for (var i = 0; i < 3; i++) { var v = s[shift(m, -i)]; if (v != null) return v; } throw Error("sem dado"); }
    function yoy(s, m) { return (at(s, m) / at(s, shift(m, -12)) - 1) * 100; }
    function mean(s, m, n) { var t = 0; for (var i = 0; i < n; i++) t += at(s, shift(m, -i)); return t / n; }
    var p2 = function (v) { return num(v) + "%"; };
    function year(s, l) { return [yoy(s, l), yoy(s, shift(l, -6)), p2]; }
    var spec = [
      ["CPIAUCNS", "inf", "CPI cheio", "em 12 meses; há seis meses era", year, "É a inflação que o consumidor sente, com alimentos e energia. Por isso oscila mais."],
      ["CPILFENS", "inf", "Núcleo do CPI", "em 12 meses; há seis meses era", year, "Tira alimentos e energia e mostra a tendência. É o que mais pesa na decisão de juros do Fed."],
      ["T10YIE", "inf", "Inflação implícita de 10 anos", "na média do mês; há seis meses era", function (s, l) { return [at(s, l), at(s, shift(l, -6)), p2]; }, "É a inflação que o mercado de títulos embute no preço. Olha para a frente, enquanto o CPI olha para trás."],
      ["INDPRO", "gro", "Produção industrial", "em 12 meses; há seis meses era", year, "Mede fábricas, minas e energia, a parte da economia que mais sente o ciclo."],
      ["PAYEMS", "gro", "Emprego (payroll)", "ao ano nos últimos 3 meses; em 12 meses é", function (s, l) { return [(Math.pow(at(s, l) / at(s, shift(l, -3)), 4) - 1) * 100, yoy(s, l), p2]; }, "Se o ritmo recente supera o de 12 meses, a contratação está acelerando. Costuma reagir com atraso."],
      ["ICSA", "gro", "Pedidos de seguro-desemprego", "na média de 3 meses; em 12 meses é", function (s, l) { return [mean(s, l, 3), mean(s, l, 12), function (v) { return num(v / 1000, 0) + " mil"; }]; }, "Sai toda semana e é o alerta mais rápido do emprego. Aqui, menos pedidos quer dizer mais crescimento."]];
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
      out.push({ name: name, lean: v >= limit ? -1 : v <= -limit ? 1 : 0, text: num(q.last) + ", " + pct(v) + " no mês", why: why });
    }
    mk("dxy", "DXY (dólar)", .8, "O dólar financia o mundo. Quando sobe, a dívida em dólar pesa mais e a liquidez aperta.");
    mk("move", "MOVE (volatilidade dos Treasuries)", 5, "Treasury é a garantia dos empréstimos. Se oscila demais, vale menos como garantia e o crédito encolhe.");
    var a = last("WDTGAL"), b = last("WDTGAL", 5);
    if (a != null && b != null) { var c = (a - b) / 1e9; out.push({ name: "TGA (conta do Tesouro)", lean: c >= 50 ? -1 : c <= -50 ? 1 : 0, text: "US$ " + num(a / 1e9, 0) + " bi, " + (c < 0 ? "−" : "+") + num(Math.abs(c), 0) + " bi em 4 semanas", src: fonte("WDTGAL"), why: "Quando o Tesouro enche o caixa, tira dinheiro do sistema. Quando gasta, devolve." }); }
    var S = series.SOFR, E = series.EFFR;
    if (S && E) {
      var m = {}; E.t.forEach(function (t, i) { m[t] = E.c[i]; });
      for (var i = S.t.length - 1; i >= 0; i--) if (m[S.t[i]] != null) {
        var x = Math.round((S.c[i] - m[S.t[i]]) * 100);
        out.push({ name: "SOFR menos Fed Funds", friction: x >= 5, lean: x >= 5 ? -1 : 0, text: (x < 0 ? "−" : "") + Math.abs(x) + " pontos-base; alerta a partir de 5", src: fonte("SOFR"), why: "Compara o custo do dinheiro com garantia e sem garantia. Se o SOFR abre para cima, falta caixa no repo." });
        break;
      }
    }
    var r = last("RPONTTLD");
    if (r != null) out.push({ name: "SRF (repo do Fed)", friction: r >= 1e10, lean: r >= 1e10 ? -1 : 0, text: "US$ " + num(r / 1e9, r >= 1e10 ? 0 : 1) + " bi; alerta a partir de 10 bi", src: fonte("RPONTTLD"), why: "É a válvula de emergência. Banco que recorre a ela não achou dinheiro no mercado." });
    var M = series.M2SL;
    if (M && M.c.length >= 13) { var f = (M.c[M.c.length - 1] / M.c[M.c.length - 13] - 1) * 100; out.push({ name: "M2 (dinheiro em circulação)", note: true, lean: 0, text: pct(f) + " em 12 meses", src: fonte("M2SL"), why: "É o pano de fundo da liquidez. Sai com atraso, então serve de contexto e não vota." }); }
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
    if (vix > 20) triggers.push("VIX acima de 20");
    if (es < -1 && dxy > 0 && gold > 0) triggers.push("S&P caindo mais de 1% com DXY e ouro subindo");
    if (es <= -.25 && btc <= -1 && oil <= -.8) triggers.push("S&P, bitcoin e Brent caindo juntos");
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
    $("call").textContent = r.call || "Sem leitura";
    $("box").className = "fa-box" + (!r.call ? "" : r.call.indexOf("Risk-on") === 0 ? " on" : r.call.indexOf("Risk-off") === 0 ? " off" : "");
    var M = { "1": "a favor", "-1": "contra" };
    $("thesis").textContent = r.triggers.length ? "Gatilho ligado: " + r.triggers.join("; ") + "." :
      "Cenário dos EUA " + (M[r.macro] || "sem leitura") + "; liquidez " + ({ "1": "a favor", "-1": "contra", "0": "dividida" }[r.liq] || "sem leitura") +
      "; mercados do dia " + ({ "1": "a favor", "-1": "contra", "0": "sem direção" }[r.day] || "sem leitura") + ".";
    function side(v) { return v === null ? "Sem leitura" : v > 0 ? "A favor" : v < 0 ? "Contra" : "Dividido"; }
    function mv(id) { var v = d[id] && d[id].m1; return isFinite(v) ? pct(v) : "sem dado"; }
    fill("layers", [["Macro", side(r.macro), r.mac.quad ? r.mac.quad[0] + ": crescimento " + (r.mac.gro ? "acelerando" : "desacelerando") + ", inflação " + (r.mac.inf ? "acelerando" : "desacelerando") : "Faltam marcadores"],
      ["Liquidez", side(r.liq), "No mês: DXY " + mv("dxy") + ", MOVE " + mv("move")],
      ["Dia", side(r.day), r.n ? r.up + " a favor, " + r.down + " contra, " + (r.n - r.up - r.down) + " sem lado" : "Sem cotações de hoje ainda"]].map(function (row) {
      var tr = el("tr"); row.forEach(function (t, i) { var td = el("td", t); if (!i) td.className = "fa-k"; tr.appendChild(td); }); return tr; }));
    fill("reasons", [["Contra", r.against], ["A favor", r.favor], ["Sem lado", r.flat]].map(function (x) {
      var p = el("p"); p.appendChild(el("b", x[0] + ": ")); p.appendChild(document.createTextNode(x[1].length ? x[1].join("; ") + "." : "nenhum bloco.")); return p; }));
    function miss() { return el("p", "Sem dado nesta atualização.", "fa-d"); }
    ["inf", "gro"].forEach(function (a) {
      var l = r.mac.marks.filter(function (m) { return m.axis === a; });
      fill(a, l.length ? l.map(function (m) { return card(m.name, m.text + ". Dado de " + m.ref + "." + (m.src || ""), m.why, m.up ? "Acelerando" : "Desacelerando", m.up === (a === "gro") ? "on" : "off"); }) : [miss()]);
    });
    fill("quad", QUADS.map(function (q) { var c = el("div", "", q === r.mac.quad ? "now" : ""); c.appendChild(el("b", q[0] + " " + q[1])); c.appendChild(document.createTextNode(q[4])); return c; }));
    $("caps").textContent = r.mac.quad ? "Agora: " + r.mac.quad[0] + ". Tetos do Farol: " + r.mac.quad[5] + ". Nos testes, o quadrante não serviu para prever o mês seguinte com segurança." : "Sem maioria nos marcadores.";
    fill("liq", r.gauges.length ? r.gauges.map(function (g) { return card(g.name, g.text + "." + (g.src || ""), g.why, g.note ? "Contexto" : g.lean > 0 ? "A favor" : g.lean < 0 ? "Contra" : "Neutro", g.lean > 0 ? "on" : g.lean < 0 ? "off" : ""); }) : [miss()]);
    function g(n) { return r.gauges.filter(function (x) { return x.name.indexOf(n) === 0; })[0]; }
    var fr = [g("SOFR"), g("SRF")], tga = g("TGA");
    fill("check", [
      ["DXY e MOVE", r.liq === null ? "sem leitura." : r.liq > 0 ? "os dois caem; o guia aceita manter ou ampliar risco, dentro dos tetos." : r.liq < 0 ? "os dois sobem; o guia pede reduzir o que oscila mais." : "não concordam; o guia não pede mudança."],
      ["Conta do Tesouro", !tga ? "sem leitura." : tga.lean < 0 ? "enchendo; tira dinheiro do sistema." : tga.lean > 0 ? "esvaziando; põe dinheiro no sistema." : "quase estável."],
      ["SOFR e SRF", fr.some(function (x) { return x && x.friction; }) ? "alerta de atrito; hora de rever posições alavancadas." : fr.every(Boolean) ? "sem alerta." : "leitura incompleta."],
      ["Quadrante", r.mac.quad ? r.mac.quad[0] + " " + r.mac.quad[1] + "; tetos: " + r.mac.quad[5] + "." : "sem maioria; manter os tetos anteriores."]
    ].map(function (x) { var li = el("li"); li.appendChild(el("b", x[0] + ": ")); li.appendChild(document.createTextNode(x[1])); return li; }));
    var parts = [], ib = d.ibov, br = d.brl;
    if (ib && isFinite(ib.last)) parts.push("Ibovespa " + num(ib.last, 0) + " (" + pct(ib.chg) + ")");
    if (br && isFinite(br.last)) parts.push("dólar R$ " + num(br.last));
    $("br").textContent = parts.length ? parts.join(". ") + ". Antes da abertura, são os números do último pregão." : "Sem dado.";
    events(r.mac, agenda);
  }

  // Agenda: datas oficiais de data/agenda-eua.json (Fed, BLS, BEA, NYSE), com o que cada resultado sugere.
  var KIND = { cpi: ["Inflação ao consumidor (CPI)", "inf"], pce: ["PCE, a inflação que o Fed usa", "inf"], nfp: ["Payroll (emprego)", "gro"], gdp: ["PIB", "gro"], fomc: ["Decisão de juros do Fed (FOMC)", "rate"] };
  var HOL = { newyear: "Ano-Novo", mlk: "Martin Luther King Jr.", wash: "Aniversário de Washington", goodfri: "Sexta-feira Santa", memorial: "Memorial Day", juneteenth: "Juneteenth", indep: "Independência dos EUA", labor: "Dia do Trabalho", thanks: "Ação de Graças", xmas: "Natal", xmaseve: "véspera de Natal" };
  function scenario(e, mac) {
    var k = KIND[e.k], f = e.exp && e.exp.pt ? e.exp.pt : null;
    var up = f ? "Acima de " + f : "Acima do esperado", dn = f ? "Abaixo de " + f : "Abaixo do esperado";
    function vs(now, dir) { return now === null ? "" : now === dir ? " e reforça a leitura atual" : " e contraria a leitura atual"; }
    var T = { inf: [up + ", pressiona os juros" + vs(mac.inf, true) + ".", dn + ", alivia os juros" + vs(mac.inf, false) + "."],
      gro: [up + ", mostra economia mais forte" + vs(mac.gro, true) + ".", dn + ", mais fraca" + vs(mac.gro, false) + "."],
      rate: ["Juros acima do esperado: aperto maior, ruim para o risco.", "Abaixo: alívio, bom para o risco."] }[k[1]];
    return { name: k[0], text: T.join(" ") };
  }
  function events(mac, agenda) {
    var now = Date.now(), FOR = -3 * 36e5;
    function day(t) { return new Date(t).toLocaleDateString("pt-BR", { timeZone: "America/Fortaleza", weekday: "long", day: "2-digit", month: "2-digit" }); }
    function hour(t) { return new Date(t).toLocaleTimeString("pt-BR", { timeZone: "America/Fortaleza", hour: "2-digit", minute: "2-digit" }); }
    var list = ((agenda && agenda.events) || []).map(function (e) { return { e: e, at: Date.parse(e.t) }; })
      .filter(function (x) { return isFinite(x.at) && x.at > now && (KIND[x.e.k] || x.e.k === "closed" || x.e.k === "early"); })
      .sort(function (a, b) { return a.at - b.at; }).slice(0, 8);
    // SITE-030: as 3 próximas datas ficam abertas; as demais vão para "Ver mais datas da agenda"
    var curta = [], mais = [], out = curta, lastD = "";
    list.forEach(function (x, i) {
      if (i === 3) { out = mais; lastD = ""; }
      var dd = day(x.at); if (dd !== lastD) { out.push(el("h4", dd.charAt(0).toUpperCase() + dd.slice(1))); lastD = dd; }
      var p = el("p"), e = x.e;
      if (KIND[e.k]) { var s = scenario(e, mac); p.appendChild(el("b", hour(x.at) + " EUA, " + s.name + ". ")); p.appendChild(document.createTextNode(s.text)); }
      else p.appendChild(el("b", e.k === "closed" ? "Bolsa de Nova York fechada" + (HOL[e.h] ? " (" + HOL[e.h] + ")" : "") + "." : "Pregão reduzido em Nova York" + (HOL[e.h] ? " (" + HOL[e.h] + ")" : "") + ": ações até " + hour(x.at) + "."));
      out.push(p);
    });
    fill("events", curta.length ? curta : [el("p", "Sem datas guardadas para os próximos dias.", "fa-d")]);
    if ($("events-mais")) { fill("events-mais", mais); $("events-mais-box").hidden = !mais.length; }
  }

  var data = null, agenda = null;
  function draw() {
    if (!data) return;
    SRC = data.series_src || {};
    var r = compute(data.quotes || {}, new Date(), data.series || {});
    render(r, agenda);
    // SITE-023: data e hora ficam no selo do título; aqui só as fontes
    $("status").textContent = "Cotações: " + ((data.sources && data.sources.quotes) || "Yahoo Finance") + ". Marcadores: " + ((data.sources && data.sources.series) || "FRED") + ".";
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
      .then(function () { if (--pend === 0 && !data) $("status").textContent = "Dados do Farol indisponíveis no momento."; });
  }
  pega("data/farol.json?t=" + Date.now());
  pega(RAMO + "?t=" + Date.now());
})();
