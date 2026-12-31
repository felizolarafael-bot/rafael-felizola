// Rendimentos — lê data/benchmark.json (conta inteira, gerado por scripts/gerar_benchmark.py)
// e data/performance.json (trades e margem, gerado por scripts/gerar_performance.py) e desenha a seção.
// Regra: só mostra porcentagens e contagens que estão nos arquivos. Nada é inventado aqui.
// 09/11/2026 (decisão do Rafael): número principal = retorno da conta inteira (ponderado pelo tempo);
// Mês a mês na mesma base; retorno sobre a margem vira "Eficiência da margem"; trades pela regra de 16/10
// (ciclo completo por ativo); um único "Como é calculado".
(function () {
  "use strict";
  var data = null, bench = null, failed = false, benchFailed = false, pending = 2;
  var MONTHS = {
    pt: ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"],
    en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
  };
  // Tradução fiel dos textos de método que vêm em português nos arquivos
  var METHOD_EN = {
    account: "End-of-day account equity (net liquidating value, the broker's official snapshots). Daily return = (today's equity − that day's deposits and withdrawals) ÷ yesterday's equity − 1; days are chained (time-weighted return). Includes open positions, interest and fees.",
    flows: "Deposits, withdrawals, reversals and transfer fees do not count as returns.",
    adjustments: "On Jul 27 and Aug 31, 2026 the equity changed because of an agreement with the broker, not because of trades; those days count as zero return, and the agreement amount (Sep 3) is treated as outside money.",
    spy: "SPY with dividends reinvested: official daily NAV published by State Street and dividends on the ex-date.",
    kelly: "Kelly criterion = win rate − (1 − win rate) ÷ payoff, where payoff = average win ÷ average loss of the year's closed trades. Read as the fraction of the average margin used that can be risked per trade."
  };

  function lang() { return (document.documentElement.lang || "pt").indexOf("pt") === 0 ? "pt" : "en"; }
  function tr(k) { var d = (window.I18N || {})[lang()] || {}; return d[k] || k; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" }[c]; }); }
  function num(v) { return typeof v === "number" && isFinite(v) ? v : null; }
  function fmtN(v, d) { var s = v.toFixed(d); return lang() === "pt" ? s.replace(".", ",") : s; }
  function fmtPct(v) {
    if (num(v) === null) return "—";
    return (v > 0 ? "+" : v < 0 ? "−" : "") + fmtN(Math.abs(v), 1) + "%";
  }
  function fmtDate(iso) {
    var p = String(iso).slice(0, 10).split("-");
    if (p.length !== 3) return esc(iso);
    // SITE-023 (23/12/2026): data em números, igual ao resto do site (dd/mm/aaaa; em inglês mm/dd/yyyy)
    return lang() === "pt" ? p[2] + "/" + p[1] + "/" + p[0] : p[1] + "/" + p[2] + "/" + p[0];
  }
  // Maior queda do pico ao vale no retorno acumulado da conta inteira (serie diaria de data/benchmark.json)
  function maxDrawdown(series) {
    var peak = 1, peakDate = null, worst = 0, from = null, to = null;
    for (var i = 0; i < series.length; i++) {
      var r = series[i], v = 1 + num(r.account_pct) / 100;
      if (!(v > 0)) continue;
      if (peakDate === null || v > peak) { peak = v; peakDate = r.date; }
      var dd = v / peak - 1;
      if (dd < worst) { worst = dd; from = peakDate; to = r.date; }
    }
    return from ? { pct: worst * 100, from: from, to: to } : null;
  }
  function fmtDM(iso) {
    var q = String(iso).slice(0, 10).split("-");
    if (q.length !== 3) return esc(iso);
    var m = MONTHS[lang()][+q[1] - 1];
    return lang() === "pt" ? (+q[2]) + "\u00a0" + m.toLowerCase() : m + "\u00a0" + (+q[2]);
  }
  function info(tip) { return ' <span class="info" tabindex="0" role="button" aria-label="' + esc(tip) + '" data-tip="' + esc(tip) + '">i</span>'; }

  // Retorno de cada mês na série acumulada: (1 + fim do mês) ÷ (1 + fim do mês anterior) − 1
  function monthlyFrom(series) {
    var ends = {}, order = [];
    series.forEach(function (p) { var m = p.date.slice(0, 7); if (!(m in ends)) order.push(m); ends[m] = p; });
    var out = [], prevA = null, prevS = null;
    order.forEach(function (m) {
      var p = ends[m];
      if (prevA === null) { prevA = p.account_pct; prevS = p.spy_pct; return; } // 1º ponto = base (31/12 do ano anterior)
      out.push({
        month: m,
        acc: ((1 + p.account_pct / 100) / (1 + prevA / 100) - 1) * 100,
        spy: ((1 + p.spy_pct / 100) / (1 + prevS / 100) - 1) * 100
      });
      prevA = p.account_pct; prevS = p.spy_pct;
    });
    return out;
  }

  function render() {
    var root = document.getElementById("perf-root");
    if (!root || pending > 0) return;
    // "Confira você mesmo" mora no index.html; sai do root antes de redesenhar e volta entre "Como é calculado" e "Atualizado em".
    var ext = document.getElementById("extratos");
    if (ext && ext.parentNode === root) root.parentNode.appendChild(ext);
    if (failed && (benchFailed || !bench)) { root.innerHTML = '<p class="perf-empty">' + esc(tr("perf.unavailable")) + "</p>"; return; }
    var d = data || {};
    var hasBench = bench && Array.isArray(bench.series) && bench.series.length > 1;

    // Número principal: retorno sobre margem (pedido do Rafael 21/12/2026); a conta inteira vai para o primeiro bloco
    // das métricas. Sem o arquivo de margem, o principal volta a ser a conta inteira.
    var marginEff = num(d.ytd_return_on_margin_pct), accYtd = hasBench ? num(bench.ytd_account_pct) : null;
    var bigM = marginEff !== null;
    var big = bigM ? marginEff : accYtd;

    // Mês a mês. SITE-024 (23/12/2026): as barras usam o retorno sobre margem de cada mês (data/performance.json,
    // a mesma base do número principal e do Calendário de resultados). Sem esse dado, volta à conta inteira.
    var bars = "", foot = [];
    var accByM = {};
    if (hasBench) monthlyFrom(bench.series).forEach(function (m) { accByM[m.month] = m.acc; });
    var margM = Array.isArray(d.monthly) && d.monthly.length && d.monthly.every(function (m) { return num(m.return_on_margin_pct) !== null; });
    if (margM || hasBench) {
      var months = margM
        ? d.monthly.map(function (m) { return { month: m.month, acc: num(m.return_on_margin_pct), n: m.closed_trades, conta: accByM[m.month] }; })
        : monthlyFrom(bench.series);
      var max = months.reduce(function (a, m) { return Math.max(a, Math.abs(m.acc)); }, 0) || 1;
      var lastM = months.length ? months[months.length - 1].month : "";
      var now = new Date(), curM = now.getFullYear() + "-" + ("0" + (now.getMonth() + 1)).slice(-2);
      var partialM = lastM === curM ? lastM : "";
      bars = months.map(function (m) {
        var v = m.acc, mi = +m.month.split("-")[1] - 1, vazio = margM && !m.n, cls = vazio ? "nil" : v >= 0 ? "pos" : "neg";   // mês sem trade: traço, sem cor
        var h = Math.max(2, Math.round(Math.abs(v) / max * 100));
        var tip = margM
          ? MONTHS[lang()][mi] + " " + m.month.slice(0, 4) + ": " + tr("perf.onMarginShort") + " " + fmtPct(v) + " · " + (m.n ? m.n + " " + tr(m.n === 1 ? "rescal.trade" : "rescal.trades") : tr("perf.noTrades")) + (num(m.conta) !== null ? " · " + tr("perf.accStat") + " " + fmtPct(m.conta) : "")
          : MONTHS[lang()][mi] + " " + m.month.slice(0, 4) + ": " + tr("perf.acc") + " " + fmtPct(v) + " · S&P 500 " + fmtPct(m.spy);
        return '<div class="perf-bar-col" title="' + esc(tip) + '" role="button" tabindex="0" aria-pressed="false">' +
          '<span class="perf-bar-val ' + cls + '">' + (vazio ? "—" : fmtPct(v)) + "</span>" +
          '<div class="perf-bar-track"><div class="perf-bar ' + cls + '" style="height:' + h + '%"></div></div>' +
          '<span class="perf-bar-label">' + MONTHS[lang()][mi] + (m.month === partialM ? "*" : "") + "</span></div>";
      }).join("");
      if (partialM) foot.push("* " + tr("perf.partial"));
    }

    // Métricas do ano em blocos iguais (regra de 16/10). Verde só quando o número é bom por critério fixo:
    // retorno sobre margem > 0, taxa de acerto >= 50%, payoff >= 1, Kelly > 0. Drawdown sempre em vermelho.
    var tiles = [];
    function tile(v, label, tip, cls) {
      tiles.push('<div class="perf-tile"><span class="perf-tile-v' + (cls ? " " + cls : "") + '">' + v + '</span><span class="perf-tile-l">' + esc(label) + (tip ? info(tip) : "") + "</span></div>");
    }
    if (bigM && accYtd !== null) tile(fmtPct(accYtd), tr("perf.accStat"), tr("perf.twrTip"), accYtd > 0 ? "pos" : (accYtd < 0 ? "neg" : ""));
    else if (!bigM && marginEff !== null) tile(fmtPct(marginEff), tr("perf.marginStat"), tr("perf.m.marginText"), marginEff > 0 ? "pos" : (marginEff < 0 ? "neg" : ""));
    if (num(d.ytd_win_rate_pct) !== null) tile(fmtN(d.ytd_win_rate_pct, 1) + "%", tr("perf.winrate"), "", num(d.ytd_win_rate_pct) >= 50 ? "pos" : "");
    if (num(d.ytd_payoff) !== null) tile(fmtN(d.ytd_payoff, 2), tr("perf.payoff"), tr("perf.payoffTip"), num(d.ytd_payoff) >= 1 ? "pos" : "");
    if (num(d.ytd_kelly_pct) !== null) tile(fmtN(d.ytd_kelly_pct, 1) + "%", tr("perf.kelly"), tr("perf.kelly.tip") + ". " + tr("perf.kellyNote"), num(d.ytd_kelly_pct) > 0 ? "pos" : "");
    if (num(d.ytd_closed_trades) !== null) tile(String(d.ytd_closed_trades), tr("perf.trades"), tr("perf.tradeTip"), "");
    var start = hasBench ? null : (d.period && d.period.start);
    var end = hasBench ? bench.period && bench.period.end : (d.period && d.period.end);
    var period = (d.period && d.period.start ? fmtDate(d.period.start) : (start ? fmtDate(start) : "")) + (end ? " – " + fmtDate(end) : "");
    var account = d.account_label ? (lang() === "en" ? String(d.account_label).replace(/conta pessoal/i, "Personal account") : d.account_label) : "";

    // Como é calculado (único)
    var bm = (bench && bench.method) || {}, pm = d.method || {};
    var bt = function (k) { return lang() === "en" ? (METHOD_EN[k] || bm[k]) : bm[k]; };
    var rows = "";
    if (hasBench) {
      if (bm.account) rows += "<p><strong>" + esc(tr("perf.m.account")) + ":</strong> " + esc(bt("account")) + "</p>";
      if (bm.flows) rows += "<p><strong>" + esc(tr("perf.m.flows")) + ":</strong> " + esc(bt("flows")) + "</p>";
      if (bm.adjustments) rows += "<p><strong>" + esc(tr("perf.m.adj")) + ":</strong> " + esc(bt("adjustments")) + "</p>";
      rows += "<p><strong>" + esc(tr("perf.m.monthly")) + ":</strong> " + esc(tr(margM ? "perf.m.monthlyMarginText" : "perf.m.monthlyText")) + "</p>";
      if (bm.spy) rows += "<p><strong>S&amp;P 500 (SPY):</strong> " + esc(bt("spy")) + "</p>";
    }
    if (marginEff !== null) rows += "<p><strong>" + esc(tr("perf.m.margin")) + ":</strong> " + esc(tr("perf.m.marginText")) + "</p>";
    rows += "<p><strong>" + esc(tr("perf.m.trade")) + ":</strong> " + esc(tr("perf.m.tradeText")) + "</p>";
    if (pm.kelly) rows += "<p><strong>" + esc(tr("perf.m.kelly")) + ":</strong> " + esc(lang() === "en" ? METHOD_EN.kelly : pm.kelly) + "</p>";

    var dd = hasBench ? maxDrawdown(bench.series) : null;
    if (dd) tile(fmtPct(dd.pct), tr("perf.dd"), tr("perf.ddTip"), "neg");
    root.innerHTML =
      '<div class="perf-grid">' +
        '<div class="card perf-ytd"><p class="perf-kicker">' + esc(tr(bigM ? "perf.ytdOnMargin" : "perf.ytd")) + "</p>" +
          '<p class="perf-big ' + (big !== null && big < 0 ? "neg" : "pos") + '">' + fmtPct(big) + "</p>" +
          '<p class="perf-sub">' + esc(tr(bigM ? "perf.onMargin" : "perf.twr")) + info(tr(bigM ? "perf.marginTip" : "perf.twrTip")) + "</p>" +
          (tiles.length ? '<p class="perf-tiles-h">' + esc(tr("perf.metricsHead")) + '</p><div class="perf-tiles">' + tiles.join("") + "</div>" : "") +
          '<div class="perf-meta">' +
            (period ? "<p>" + period + (account ? " · " + esc(account) : "") + "</p>" : (account ? "<p>" + esc(account) + "</p>" : "")) +
          "</div>" +
        "</div>" +
        '<div id="bench-root" class="bench"></div>' +
        (bars ? '<div class="card perf-months"><p class="perf-kicker">' + esc(tr(margM ? "perf.monthlyMargin" : "perf.monthly")) + "</p>" +
          '<p id="perf-month-pick" class="perf-month-pick" hidden aria-live="polite"></p>' +
          '<div class="perf-bars">' + bars + "</div>" +
          (foot.length ? '<p class="perf-foot">' + esc(foot.join("   ·   ")) + "</p>" : "") +
        "</div>" : "") +
      "</div>" +
      '<details class="perf-method"><summary>' + esc(tr("perf.method")) + "</summary>" + rows +
        "</details>" +
      '<p class="perf-foot">' + esc(tr("perf.disclaimer")) + "</p>";   // SITE-023: a data fica só no selo do título
    if (ext) { var ft = root.querySelector(":scope > .perf-foot:last-child"); if (ft) root.insertBefore(ext, ft); }
    var su = document.getElementById("site-updated"), lu = (bench && bench.last_updated) || d.last_updated;
    if (su && lu) { su.textContent = tr("footer.updated") + " " + fmtDate(lu) + " " + tr("footer.at") + " " + String(lu).slice(11, 16) + " " + tr("footer.tz"); su.hidden = false; }
    document.dispatchEvent(new Event("perfrendered"));
  }

  document.addEventListener("langchange", render);
  function done() { pending -= 1; render(); }
  fetch("data/performance.json?t=" + Date.now(), { cache: "no-store" })
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(function (j) { data = j; }).catch(function () { failed = true; }).then(done);
  fetch("data/benchmark.json?t=" + Date.now(), { cache: "no-store" })
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(function (j) { bench = j; }).catch(function () { benchFailed = true; }).then(done);
})();

// SITE-034 (31/12/2026): no celular os percentuais das barras são pequenos; tocar numa barra mostra o mês em tamanho grande.
(function () {
  function mostra(col) {
    var pick = document.getElementById("perf-month-pick"); if (!pick || !col) return;
    var v = col.querySelector(".perf-bar-val"), l = col.querySelector(".perf-bar-label");
    pick.textContent = (l ? l.textContent : "") + ": " + (v ? v.textContent : "");
    pick.className = "perf-month-pick " + (v && v.classList.contains("neg") ? "neg" : v && v.classList.contains("pos") ? "pos" : "");
    pick.hidden = false;
    document.querySelectorAll(".perf-bar-col[aria-pressed]").forEach(function (c) { c.setAttribute("aria-pressed", c === col ? "true" : "false"); });
  }
  document.addEventListener("click", function (e) { var c = e.target.closest && e.target.closest(".perf-bar-col"); if (c) mostra(c); });
  document.addEventListener("keydown", function (e) {
    var c = e.target.closest && e.target.closest(".perf-bar-col");
    if (c && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); mostra(c); }
  });
})();
