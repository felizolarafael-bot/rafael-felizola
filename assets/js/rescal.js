// Calendario de resultados (TAREFA 07/12/2026) — le data/performance.json (campo daily) e data/agenda-eua.json
// (feriados da NYSE, k=closed) e desenha o card logo abaixo do Mes a mes, na secao Rendimentos.
// Cada dia = P&L dos trades fechados no dia / margem media do mes (gerado por scripts/gerar_performance.py).
// Regra: so mostra as porcentagens e contagens que estao no arquivo. Nada e calculado alem da soma da semana.
(function () {
  "use strict";
  var perf = null, bench = null, closed = {}, pending = 3, failed = false, cur = null;
  var MONTHS = {
    pt: ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"],
    en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]
  };
  var WD = { pt: ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"], en: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] };

  function lang() { return (document.documentElement.lang || "pt").indexOf("pt") === 0 ? "pt" : "en"; }
  function tr(k) { var d = (window.I18N || {})[lang()] || {}; return d[k] || k; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" }[c]; }); }
  function num(v) { return typeof v === "number" && isFinite(v) ? v : null; }
  function info(tip) { return ' <span class="info" tabindex="0" role="button" aria-label="' + esc(tip) + '" data-tip="' + esc(tip) + '">i</span>'; }
  // % com 2 casas (as mesmas do arquivo), sinal e virgula em PT
  function fmtPct(v) {
    if (num(v) === null) return "—";
    var s = Math.abs(v).toFixed(2); if (lang() === "pt") s = s.replace(".", ",");
    return (v > 0 ? "+" : v < 0 ? "−" : "") + s + "%";
  }
  // Mesmo cálculo e arredondamento da barra "Mês a mês" em performance.js (monthlyFrom + fmtPct, 1 casa).
  // (1 + account_pct do último dia do mês) ÷ (1 + account_pct do último dia do mês anterior) − 1.
  // O 1º ponto da série (31/12 do ano anterior) é só a base, não é um mês. Não é "account_pct / prev - 1".
  function monthlyFrom(series) {
    var ends = {}, order = [];
    series.forEach(function (p) { var m = p.date.slice(0, 7); if (!(m in ends)) order.push(m); ends[m] = p; });
    var out = [], prevA = null, prevS = null;
    order.forEach(function (m) {
      var p = ends[m];
      if (prevA === null) { prevA = p.account_pct; prevS = p.spy_pct; return; }
      out.push({
        month: m,
        acc: ((1 + p.account_pct / 100) / (1 + prevA / 100) - 1) * 100,
        spy: ((1 + p.spy_pct / 100) / (1 + prevS / 100) - 1) * 100
      });
      prevA = p.account_pct; prevS = p.spy_pct;
    });
    return out;
  }
  function fmtPctBar(v) {
    if (num(v) === null) return "—";
    var s = Math.abs(v).toFixed(1); if (lang() === "pt") s = s.replace(".", ",");
    return (v > 0 ? "+" : v < 0 ? "−" : "") + s + "%";
  }
  function cls(v) { return v > 0 ? "pos" : v < 0 ? "neg" : ""; }
  function tone(v) { return v > 0 ? "is-pos" : v < 0 ? "is-neg" : "is-zero"; }
  function nTrades(n) { return n + " " + tr(n === 1 ? "rescal.trade" : "rescal.trades"); }
  function iso(dt) { return dt.getUTCFullYear() + "-" + ("0" + (dt.getUTCMonth() + 1)).slice(-2) + "-" + ("0" + dt.getUTCDate()).slice(-2); }
  function dm(dt) {
    var d = ("0" + dt.getUTCDate()).slice(-2), m = ("0" + (dt.getUTCMonth() + 1)).slice(-2);
    return lang() === "pt" ? d + "/" + m : m + "/" + d;
  }
  function addDays(dt, n) { return new Date(dt.getTime() + n * 86400000); }

  // meses do ano corrente (ano de period.end) que tem dias com trade fechado
  function months() {
    var daily = perf && Array.isArray(perf.daily) ? perf.daily : [];
    var year = perf && perf.period && perf.period.end ? String(perf.period.end).slice(0, 4) : "";
    var out = [];
    daily.forEach(function (x) { var m = String(x.date).slice(0, 7); if (m.slice(0, 4) === year && out.indexOf(m) < 0) out.push(m); });
    return out.sort();
  }

  function host() {
    var h = document.getElementById("rescal-root");
    if (h) return h;
    var grid = document.querySelector("#perf-root .perf-grid");
    if (!grid) return null;
    h = document.createElement("div");
    h.id = "rescal-root";
    h.className = "card rescal";
    grid.appendChild(h);   // depois do card Mes a mes (ultimo item da grade)
    return h;
  }

  function render() {
    if (pending > 0) return;
    var list = months();
    var old = document.getElementById("rescal-root");
    if (failed || !list.length) { if (old) old.parentNode.removeChild(old); return; }   // sem o campo daily: o card nao aparece
    var root = host(); if (!root) return;
    if (!cur || list.indexOf(cur) < 0) cur = list[list.length - 1];   // abre no mes mais recente
    var idx = list.indexOf(cur), L = lang();
    var y = +cur.slice(0, 4), mo = +cur.slice(5, 7) - 1;
    var byDay = {};
    perf.daily.forEach(function (x) { if (String(x.date).slice(0, 7) === cur) byDay[x.date] = x; });
    var mrow = (perf.monthly || []).filter(function (m) { return m.month === cur; })[0] || {};
    var mv = num(mrow.return_on_margin_pct), mt = typeof mrow.closed_trades === "number" ? mrow.closed_trades : null;
    var acc = null;
    if (bench && Array.isArray(bench.series) && bench.series.length > 1) {
      var monthsAcc = monthlyFrom(bench.series);
      for (var i = 0; i < monthsAcc.length; i++) if (monthsAcc[i].month === cur) acc = num(monthsAcc[i].acc);
    }

    // semanas de domingo a sabado que cobrem o mes; so os dias do mes mostrado entram (a soma das semanas da o mes)
    var first = new Date(Date.UTC(y, mo, 1)), last = new Date(Date.UTC(y, mo + 1, 0));
    var weeks = [];
    for (var ws = addDays(first, -first.getUTCDay()); ws <= last; ws = addDays(ws, 7)) {
      var days = [], sum = 0, cnt = 0, any = false;
      for (var i = 0; i < 7; i++) {
        var dt = addDays(ws, i), k = iso(dt), inM = dt.getUTCMonth() === mo, x = inM ? byDay[k] : null;
        if (x) { sum += x.return_on_margin_pct; cnt += x.closed_trades; any = true; }
        days.push({ dt: dt, key: k, inMonth: inM, off: i === 0 || i === 6 || !!closed[k], hol: !!closed[k], x: x });
      }
      weeks.push({ from: ws, to: addDays(ws, 6), days: days, sum: Math.round(sum * 100) / 100, cnt: cnt, any: any });
    }

    var head = WD[L].map(function (w, i) { return '<div class="rescal-h' + (i === 0 || i === 6 ? " is-off" : "") + '" role="columnheader">' + esc(w) + "</div>"; }).join("") +
      '<div class="rescal-h rescal-h-wk" role="columnheader">' + esc(tr("rescal.week")) + "</div>";
    var cells = weeks.map(function (w) {
      return w.days.map(function (d) {
        if (!d.inMonth) return '<div class="rescal-d is-out" aria-hidden="true"></div>';
        var c = "rescal-d" + (d.off ? " is-off" : "") + (d.x ? " has " + tone(d.x.return_on_margin_pct) : "");
        var inner = '<span class="rescal-n">' + d.dt.getUTCDate() + (d.hol ? '<span class="rescal-hol">' + esc(tr("rescal.closed")) + "</span>" : "") + "</span>" +
          (d.x ? '<span class="rescal-v ' + cls(d.x.return_on_margin_pct) + '">' + fmtPct(d.x.return_on_margin_pct) + '</span><span class="rescal-t">' + esc(nTrades(d.x.closed_trades)) + "</span>" : "");
        return d.x
          ? '<button type="button" class="' + c + '" data-day="' + d.key + '" title="' + esc(tr("rescal.click")) + '">' + inner + "</button>"
          : '<div class="' + c + '">' + inner + "</div>";
      }).join("") +
        '<div class="rescal-w"><span class="rescal-wr">' + dm(w.from) + "–" + dm(w.to) + "</span>" +
        (w.any ? '<span class="rescal-v ' + cls(w.sum) + '">' + fmtPct(w.sum) + '</span><span class="rescal-t">' + esc(nTrades(w.cnt)) + "</span>" : '<span class="rescal-t">—</span>') + "</div>";
    }).join("");

    // celular: lista dos dias com trade, agrupada por semana, com a soma da semana
    var mlist = weeks.filter(function (w) { return w.any; }).map(function (w) {
      return '<li class="rescal-li-wk"><div class="rescal-li-h"><span class="rescal-wr">' + esc(tr("rescal.week")) + " " + dm(w.from) + "–" + dm(w.to) + '</span><span class="rescal-v ' + cls(w.sum) + '">' + fmtPct(w.sum) + '</span><span class="rescal-t">' + esc(nTrades(w.cnt)) + "</span></div><ul>" +
        w.days.filter(function (d) { return d.x; }).map(function (d) {
          return '<li><button type="button" class="rescal-li ' + tone(d.x.return_on_margin_pct) + '" data-day="' + d.key + '"><span class="rescal-li-d">' + esc(WD[L][d.dt.getUTCDay()]) + " " + dm(d.dt) + '</span><span class="rescal-v ' + cls(d.x.return_on_margin_pct) + '">' + fmtPct(d.x.return_on_margin_pct) + '</span><span class="rescal-t">' + esc(nTrades(d.x.closed_trades)) + "</span></button></li>";
        }).join("") + "</ul></li>";
    }).join("");

    root.innerHTML =
      '<div class="rescal-top"><p class="perf-kicker rescal-title">' + esc(tr("rescal.title")) + info(tr("rescal.tip")) + "</p>" +
        '<div class="rescal-nav"><button type="button" class="rescal-arrow" data-go="-1" aria-label="' + esc(tr("rescal.prev")) + '"' + (idx <= 0 ? " disabled" : "") + ">‹</button>" +
        '<span class="rescal-month" aria-live="polite">' + esc(MONTHS[L][mo]) + " " + y + "</span>" +
        '<button type="button" class="rescal-arrow" data-go="1" aria-label="' + esc(tr("rescal.next")) + '"' + (idx >= list.length - 1 ? " disabled" : "") + ">›</button></div></div>" +
      '<div class="perf-tiles rescal-tiles">' +
        '<div class="perf-tile"><span class="perf-tile-v' + (mv === null || !cls(mv) ? "" : " " + cls(mv)) + '">' + fmtPct(mv) + '</span><span class="perf-tile-l">' + esc(tr("rescal.mret")) + "</span></div>" +
        '<div class="perf-tile"><span class="perf-tile-v">' + (mt === null ? "—" : mt) + '</span><span class="perf-tile-l">' + esc(tr("rescal.mtrades")) + "</span></div>" +
        '<div class="perf-tile"><span class="perf-tile-v' + (acc === null || !cls(acc) ? "" : " " + cls(acc)) + '">' + fmtPctBar(acc) + '</span><span class="perf-tile-l">' + esc(tr("rescal.macc")) + info(tr("rescal.maccTip")) + "</span></div></div>" +
      '<div class="rescal-grid">' + head + cells + "</div>" +
      '<ul class="rescal-list">' + (mlist || '<li class="rescal-empty">' + esc(tr("rescal.empty")) + "</li>") + "</ul>" +
      '<p class="rescal-hint">' + esc(tr("rescal.hint")) + "</p>" +
      '<p class="perf-foot rescal-foot">' + esc(tr("perf.disclaimer")) + "</p>";
  }

  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest(".rescal-arrow");
    if (a) {
      if (a.disabled) return;
      var list = months(), i = list.indexOf(cur) + (+a.getAttribute("data-go"));
      if (i >= 0 && i < list.length) { cur = list[i]; render(); }
      return;
    }
    var d = e.target.closest && e.target.closest("#rescal-root [data-day]");
    if (d) {
      document.dispatchEvent(new CustomEvent("rescal:day", { detail: d.getAttribute("data-day") }));
      var t = document.getElementById("trades"); if (t) t.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  });
  document.addEventListener("perfrendered", render);   // o performance.js redesenha a secao (inclusive na troca de idioma)
  function done() { pending -= 1; render(); }
  fetch("data/performance.json?t=" + Date.now(), { cache: "no-store" })
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(function (j) { perf = j; }).catch(function () { failed = true; }).then(done);
  fetch("data/agenda-eua.json?t=" + Date.now(), { cache: "no-store" })
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(function (j) {
      (j.events || []).forEach(function (e) { if (e.k === "closed" && e.t) closed[String(e.t).slice(0, 10)] = true; });
    }).catch(function () {}).then(done);
  fetch("data/benchmark.json?t=" + Date.now(), { cache: "no-store" })
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(function (j) { bench = j; }).catch(function () { bench = null; }).then(done);
})();
