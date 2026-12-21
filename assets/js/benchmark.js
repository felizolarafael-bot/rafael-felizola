// Comparativo no ano: conta inteira × SPY — lê data/benchmark.json (gerado por scripts/gerar_benchmark.py).
// Regra: só desenha porcentagens que estão no arquivo. Nada é inventado aqui.
(function () {
  "use strict";
  var data = null, failed = false, MARG = null;
  var T = {
    pt: {
      kicker: "Conta inteira × S&P 500 no ano", kickerB3: "Conta inteira × S&P 500 e B3 no ano", kickerAll: "Conta inteira × S&P 500, B3 e juros BR no ano", acc: "Minha conta", short: "Conta", spy: "S&P 500", ibov: "B3 em US$", cdi: "Juros BR em US$", margLbl: "Retorno sobre margem no ano (trades fechados)",
      sub: "Retorno acumulado sobre o patrimônio inteiro da conta. Depósitos e saques não contam como ganho nem como perda: só o resultado das operações entra neste número. S&P 500 medido pelo ETF SPY, com dividendos reinvestidos.",
      subB3: " A linha verde é a B3 (índice Ibovespa) convertida para dólar pelo câmbio do dia, com dividendos reinvestidos.",
      subCDI: " A linha roxa são os juros brasileiros (CDI) acumulados e convertidos para dólar pelo câmbio do dia.",
      diff: "Por que é diferente do +109%?", diffText: "Aqui a base é o patrimônio inteiro da conta, com as posições abertas. O número do cartão No ano é sobre a margem utilizada e conta só os trades fechados; por isso os dois são diferentes.", method: "Como é calculado",
      table: "Ver em tabela (fim de cada mês)", month: "Mês", unavailable: "Comparativo indisponível no momento.",
      until: "até", pts: "p.p.", ahead: "acima do S&P 500", behind: "abaixo do S&P 500",
      m: { account: "Conta", flows: "Depósitos e saques", adjustments: "Acordo com a corretora", spy: "S&P 500 (SPY)", ibov: "B3 em US$", cdi: "Juros brasileiros (CDI) em US$", difference: "Diferença para o número acima" },
      audit: "Auditoria.", updated: "Atualizado em", source: "Fonte", methodLabel: "Método",
      dataLink: "Ver os dados",
      pause: "Trecho reto de 27/07 a 31/08/2026: em 28/07 a corretora encerrou posições da conta, cancelou esses encerramentos em 31/08 e houve um acordo com ela em 03/09 (está nos extratos de julho a setembro, em Operações). Nesse período o retorno da conta é zero, e o valor do acordo entra como dinheiro de fora, não como ganho."
    },
    en: {
      kicker: "Whole account × S&P 500 this year", kickerB3: "Whole account × S&P 500 and B3 this year", kickerAll: "Whole account × S&P 500, B3 and Brazil rates this year", acc: "My account", short: "Account", spy: "S&P 500", ibov: "B3 in US$", cdi: "Brazil rates in US$", margLbl: "Return on margin this year (closed trades)",
      sub: "Cumulative return on the whole account equity. Deposits and withdrawals count neither as gains nor as losses: only the result of the trades goes into this number. S&P 500 measured by the SPY ETF, with dividends reinvested.",
      subB3: " The green line is Brazil's B3 (Ibovespa index) converted to US dollars at the day's exchange rate, with dividends reinvested.",
      subCDI: " The purple line is Brazilian interest rates (CDI) compounded and converted to US dollars at the day's exchange rate.",
      diff: "Why is it different from the big number?", diffText: "Here the base is the whole account equity, including open positions. The Year to date number is on the margin used and counts only closed trades, so the two differ.", method: "How it is calculated",
      table: "View as table (end of each month)", month: "Month", unavailable: "Comparison unavailable right now.",
      until: "through", pts: "pts", ahead: "ahead of the S&P 500", behind: "behind the S&P 500",
      m: { account: "Account", flows: "Deposits and withdrawals", adjustments: "Agreement with the broker", spy: "S&P 500 (SPY)", ibov: "B3 in US$", cdi: "Brazilian interest rates (CDI) in US$", difference: "Difference from the number above" },
      audit: "Audit.", updated: "Updated", source: "Source", methodLabel: "Method",
      dataLink: "View the data",
      pause: "Flat stretch from 07/27 to 08/31/2026: on 07/28 the broker closed positions in the account, reversed those closings on 08/31, and an agreement with the broker followed on 09/03 (shown in the July to September statements, under Trades). The account counts as zero return during that period, and the settlement amount enters as outside money, not as a gain."
    }
  };
  var METHOD_EN = {
    account: "End-of-day account equity (net liquidating value, the broker's official snapshots). Daily return = (today's equity − that day's deposits and withdrawals) ÷ yesterday's equity − 1; days are chained (time-weighted return). Includes open positions, interest and fees.",
    flows: "Deposits, withdrawals, reversals and transfer fees do not count as returns.",
    adjustments: "On Jul 27 and Aug 31, 2026 the equity changed because of an agreement with the broker, not because of trades; those days count as zero return, and the agreement amount (Sep 3) is treated as outside money.",
    spy: "SPY with dividends reinvested: official daily NAV published by State Street and dividends on the ex-date.",
    ibov: "B3 (Ibovespa index) in US dollars: daily closing level of the index divided by the day's exchange rate (reais per dollar), so it is compared in the same currency as the account and the SPY. Total-return index (dividends reinvested). Days without a session repeat the last value.",
    cdi: "Brazilian interest rates (CDI) in US dollars: the official daily CDI from the Central Bank of Brazil, compounded in reais and divided by the change in the exchange rate (reais per dollar) over the same period, so it is compared in the same currency as the account and the SPY. Days without a rate repeat the last value.",
    difference: "This is the return on the whole account. The big number above is on the margin used and counts only closed trades, so the two differ."
  };
  var METHOD_PT = {
    ibov: "B3 (índice Ibovespa) em dólar: fechamento diário do índice dividido pelo dólar do dia (reais por dólar), para comparar na mesma moeda da conta e do SPY. Índice de retorno total (dividendos reinvestidos). Dias sem pregão repetem o último valor.",
    cdi: "Juros brasileiros (CDI) em dólar: CDI diário oficial do Banco Central acumulado em reais, dividido pela variação do dólar (reais por dólar) no mesmo período, para comparar na mesma moeda da conta e do SPY. Dias sem taxa repetem o último valor."
  };
  var MONTHS = {
    pt: ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"],
    en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
  };
  var C_ACC = "#c9a227", C_SPY = "#4a86e0", C_IBV = "#34c26b", C_CDI = "#a78bfa";
  function hasB(s) { return s.length > 0 && s.every(function (p) { return typeof p.ibov_pct === "number" && isFinite(p.ibov_pct); }); }

  function hasC(s) { return s.length > 0 && s.every(function (p) { return typeof p.cdi_pct === "number" && isFinite(p.cdi_pct); }); }

  function lang() { return (document.documentElement.lang || "pt").indexOf("pt") === 0 ? "pt" : "en"; }
  function t() { return T[lang()]; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" }[c]; }); }
  function fmt(v) { var s = Math.abs(v).toFixed(1); if (lang() === "pt") s = s.replace(".", ","); return (v > 0 ? "+" : v < 0 ? "−" : "") + s + "%"; }
  function fmtPts(v) { var s = Math.abs(v).toFixed(1); if (lang() === "pt") s = s.replace(".", ","); return s + " " + t().pts; }
  function fmtDay(iso) { var p = iso.split("-"); return lang() === "pt" ? (+p[2]) + " " + MONTHS.pt[+p[1] - 1] + " " + p[0] : MONTHS.en[+p[1] - 1] + " " + (+p[2]) + ", " + p[0]; }
  function fmtUpdated(iso) {
    if (!iso) return "";
    var day = fmtDay(String(iso).slice(0, 10)), hm = String(iso).slice(11, 16);
    return lang() === "pt" ? day + " às " + hm + " (horário de Fortaleza)" : day + " at " + hm + " (Fortaleza time)";
  }
  var DATA_URL = "https://felizolarafael-bot.github.io/rafael-felizola/data/benchmark.json";

  // 06/11: o desenho usa a largura real do quadro (1 unidade = 1 px), para o texto do gráfico
  // ter sempre o mesmo tamanho em qualquer janela (antes: 760 ou 400 fixos, esticados pelo navegador).
  function dims() {
    var r = document.getElementById("bench-root"), wrap = r && r.querySelector(".bm-wrap");
    var w = Math.round(wrap ? wrap.clientWidth : (r ? r.clientWidth - 48 : 720));
    w = Math.max(280, w || 720);
    var small = w < 520;
    return small ? { W: w, H: Math.round(Math.max(240, Math.min(320, w * 0.78))), L: 54, R: 40, TOP: 14, B: 28, small: true }
                 : { W: w, H: Math.round(Math.max(260, Math.min(340, w * 0.42))), L: 46, R: 184, TOP: 16, B: 30, small: false };
  }
  function ytdTxt() { var b = document.querySelector("#perf-root .perf-big"); return b ? b.textContent : "número grande"; }
  function chart(s, D) {
    var W = D.W, H = D.H, L = D.L, R = D.R, TOP = D.TOP, B = D.B;
    var vals = [];
    var B3 = hasB(s), CD = hasC(s);
    s.forEach(function (p) { vals.push(p.account_pct, p.spy_pct); if (B3) vals.push(p.ibov_pct); if (CD) vals.push(p.cdi_pct); });
    var lo = Math.min(0, Math.min.apply(null, vals)), hi = Math.max(0, Math.max.apply(null, vals));
    var step = [5, 10, 20, 25, 50, 100].filter(function (k) { return (hi - lo) / k <= 6; })[0] || 100;
    lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step;
    var n = s.length - 1;
    var x = function (i) { return L + (W - L - R) * i / n; };
    var y = function (v) { return TOP + (H - TOP - B) * (hi - v) / (hi - lo); };
    var grid = "";
    for (var v = lo; v <= hi + 1e-9; v += step) {
      grid += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v) + '" y2="' + y(v) + '" class="bm-grid' + (v === 0 ? " bm-zero" : "") + '"/>' +
        '<text x="' + (L - 8) + '" y="' + (y(v) + 4) + '" class="bm-ax" text-anchor="end">' + (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v) + "%</text>";
    }
    var ticks = "", seen = {}, nm = 0;
    s.forEach(function (p, i) {
      var m = p.date.slice(0, 7);
      if (i > 0 && !seen[m]) { seen[m] = 1; if (D.small && (nm++ % 2)) return; ticks += '<text x="' + x(i) + '" y="' + (H - 8) + '" class="bm-ax" text-anchor="middle">' + MONTHS[lang()][+m.slice(5) - 1] + "</text>"; }
    });
    function path(k) { return s.map(function (p, i) { return (i ? "L" : "M") + x(i).toFixed(1) + " " + y(p[k]).toFixed(1); }).join(""); }
    var last = s[n];
    var FR = D.small ? 11 : 17;   // raio da foto (assets/img/foto-marca.png, 72×72, redonda)
    var ya = y(last.account_pct), ys = y(last.spy_pct), yb = B3 ? y(last.ibov_pct) : 0, yc = CD ? y(last.cdi_pct) : 0;
    // rótulos do fim das linhas: afasta os que ficariam a menos de 20 px um do outro (16/12: mais folga, pedido do Rafael)
    var lab = [{ k: "a", y: ya }, { k: "s", y: ys }].concat(B3 ? [{ k: "b", y: yb }] : []).concat(CD ? [{ k: "c", y: yc }] : []).sort(function (m, q) { return m.y - q.y; });
    for (var it = 0; it < 8; it++) for (var j = 1; j < lab.length; j++) { var dd = 20 - (lab[j].y - lab[j - 1].y); if (dd > 0) { lab[j - 1].y -= dd / 2; lab[j].y += dd / 2; } }
    lab.forEach(function (m) { if (m.k === "a") ya = m.y; else if (m.k === "s") ys = m.y; else if (m.k === "b") yb = m.y; else yc = m.y; });
    // foto do Rafael (pedidos dele 08/12/2026): no computador, em cima do nome "Conta +X%"; no celular, que não
    // mostra os nomes, ao lado do fim da linha, ligada por um traço curto. Se não couber em cima, vai para baixo do nome.
    var fx, fy, ligar = D.small;
    if (D.small) { fx = x(n) + 10 + FR; fy = y(last.account_pct); }
    else {
      fx = x(n) + 16 + FR; fy = ya - 13 - FR;
      if (fy - FR < 2) fy = ya + 10 + FR;
    }
    // rótulo do fim da linha: traço fino da ponta da linha até o rótulo (quando ele foi afastado), nome discreto e valor na cor da série
    function endLbl(yv, yl, cor, nome, val) {
      var x0 = x(n) + 6, x1 = x(n) + 12;
      var traco = Math.abs(yl - yv) > 1.5 ? '<path d="M' + x0 + " " + yv.toFixed(1) + "C" + (x0 + 4) + " " + yv.toFixed(1) + " " + (x1 - 4) + " " + yl.toFixed(1) + " " + x1 + " " + yl.toFixed(1) + '" fill="none" stroke="' + cor + '" stroke-width="1.2" stroke-opacity=".7"/>' : "";
      if (!nome) return traco;
      return traco + '<text x="' + (x(n) + 16) + '" y="' + (yl + 5) + '" class="bm-lbl"><tspan class="bm-lbl-n">' + esc(nome) + '</tspan> <tspan style="fill:' + cor + '">' + val + "</tspan></text>";
    }
    return '<svg class="bm-svg" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="' + esc(t().kicker + ": " + t().acc + " " + fmt(last.account_pct) + ", " + t().spy + " " + fmt(last.spy_pct) + (B3 ? ", " + t().ibov + " " + fmt(last.ibov_pct) : "") + (CD ? ", " + t().cdi + " " + fmt(last.cdi_pct) : "")) + '">' +
      grid + ticks +
      (CD ? '<path d="' + path("cdi_pct") + '" fill="none" stroke="' + C_CDI + '" stroke-width="2" stroke-linejoin="round"/>' : "") +
      (B3 ? '<path d="' + path("ibov_pct") + '" fill="none" stroke="' + C_IBV + '" stroke-width="2" stroke-linejoin="round"/>' : "") +
      '<path d="' + path("spy_pct") + '" fill="none" stroke="' + C_SPY + '" stroke-width="2" stroke-linejoin="round"/>' +
      '<path d="' + path("account_pct") + '" fill="none" stroke="' + C_ACC + '" stroke-width="2" stroke-linejoin="round"/>' +
      (ligar ? '<line x1="' + x(n) + '" y1="' + y(last.account_pct) + '" x2="' + (fx - FR) + '" y2="' + fy + '" stroke="' + C_ACC + '" stroke-width="1.5" stroke-opacity=".6"/>' : "") +
      '<circle cx="' + x(n) + '" cy="' + y(last.account_pct) + '" r="4" fill="' + C_ACC + '" stroke="#131920" stroke-width="2"/>' +
      '<g class="bm-foto" data-r="' + FR + '"><circle cx="' + fx + '" cy="' + fy + '" r="' + (FR + 2) + '" fill="#131920" stroke="' + C_ACC + '" stroke-width="2"/>' +
      '<image href="assets/img/foto-marca.png" x="' + (fx - FR).toFixed(1) + '" y="' + (fy - FR).toFixed(1) + '" width="' + (2 * FR) + '" height="' + (2 * FR) + '" preserveAspectRatio="xMidYMid slice"/></g>' +
      '<circle cx="' + x(n) + '" cy="' + y(last.spy_pct) + '" r="3.5" fill="' + C_SPY + '" stroke="#131920" stroke-width="1.5"/>' +
      (B3 ? '<circle cx="' + x(n) + '" cy="' + y(last.ibov_pct) + '" r="3.5" fill="' + C_IBV + '" stroke="#131920" stroke-width="1.5"/>' : "") +
      (CD ? '<circle cx="' + x(n) + '" cy="' + y(last.cdi_pct) + '" r="3.5" fill="' + C_CDI + '" stroke="#131920" stroke-width="1.5"/>' : "") +
      (D.small ? "" : '<text x="' + (x(n) + 16) + '" y="' + (ya + 5) + '" class="bm-lbl bm-lbl-acc" style="fill:' + C_ACC + '">' + (MARG !== null ? "<title>" + esc(t().margLbl) + "</title>" + fmt(MARG) : fmt(last.account_pct)) + "</text>" +
      endLbl(y(last.account_pct), ya, C_ACC, "", "") +
      endLbl(y(last.spy_pct), ys, C_SPY, t().spy, fmt(last.spy_pct)) +
      (B3 ? endLbl(y(last.ibov_pct), yb, C_IBV, t().ibov, fmt(last.ibov_pct)) : "") +
      (CD ? endLbl(y(last.cdi_pct), yc, C_CDI, t().cdi, fmt(last.cdi_pct)) : "")) +
      '<g class="bm-hover" style="display:none"><line class="bm-cross" y1="' + TOP + '" y2="' + (H - B) + '"/>' +
      '<circle class="bm-ha" r="4" fill="' + C_ACC + '" stroke="#131920" stroke-width="2"/><circle class="bm-hs" r="4" fill="' + C_SPY + '" stroke="#131920" stroke-width="2"/>' +
      (B3 ? '<circle class="bm-hb" r="4" fill="' + C_IBV + '" stroke="#131920" stroke-width="2"/>' : "") +
      (CD ? '<circle class="bm-hc" r="4" fill="' + C_CDI + '" stroke="#131920" stroke-width="2"/>' : "") + '</g>' +
      '<rect class="bm-hit" x="' + L + '" y="0" width="' + (W - L - R) + '" height="' + H + '" fill="transparent"/>' +
      "</svg>";
  }

  function wire(root, s, D) {
    var svg = root.querySelector(".bm-svg"), tip = root.querySelector(".bm-tip"), g = svg.querySelector(".bm-hover");
    var lbl = svg.querySelector(".bm-lbl-acc"), foto = svg.querySelector(".bm-foto");
    if (lbl && foto) {   // foto centralizada em cima do "+X%" da conta (sem o nome "Conta": pedido do Rafael 08/12/2026)
      try { foto.setAttribute("transform", "translate(" + (lbl.getComputedTextLength() / 2 - (+foto.getAttribute("data-r"))).toFixed(1) + ",0)"); } catch (e) {}
    }
    var hit = svg.querySelector(".bm-hit");
    var L = D.L, W = D.W, R = D.R, n = s.length - 1;
    function show(ev) {
      var r = svg.getBoundingClientRect(), cx = (ev.touches ? ev.touches[0].clientX : ev.clientX);
      var vx = (cx - r.left) / r.width * W;
      var i = Math.max(0, Math.min(n, Math.round((vx - L) / (W - L - R) * n)));
      var p = s[i], px = L + (W - L - R) * i / n;
      var la = svg.querySelector('path[stroke="' + C_ACC + '"]'), ls = svg.querySelector('path[stroke="' + C_SPY + '"]');
      var ya = +la.getAttribute("d").split(/[ML]/)[i + 1].split(" ")[1], ysp = +ls.getAttribute("d").split(/[ML]/)[i + 1].split(" ")[1];
      g.style.display = "";
      g.querySelector(".bm-cross").setAttribute("x1", px); g.querySelector(".bm-cross").setAttribute("x2", px);
      g.querySelector(".bm-ha").setAttribute("cx", px); g.querySelector(".bm-ha").setAttribute("cy", ya);
      g.querySelector(".bm-hs").setAttribute("cx", px); g.querySelector(".bm-hs").setAttribute("cy", ysp);
      var hb = g.querySelector(".bm-hb"), lb = svg.querySelector('path[stroke="' + C_IBV + '"]');
      if (hb && lb) { hb.setAttribute("cx", px); hb.setAttribute("cy", +lb.getAttribute("d").split(/[ML]/)[i + 1].split(" ")[1]); }
      var hc = g.querySelector(".bm-hc"), lc = svg.querySelector('path[stroke="' + C_CDI + '"]');
      if (hc && lc) { hc.setAttribute("cx", px); hc.setAttribute("cy", +lc.getAttribute("d").split(/[ML]/)[i + 1].split(" ")[1]); }
      tip.innerHTML = "<strong>" + esc(fmtDay(p.date)) + "</strong>" +
        '<span><i style="background:' + C_ACC + '"></i>' + esc(t().acc) + " <b>" + fmt(p.account_pct) + "</b></span>" +
        '<span><i style="background:' + C_SPY + '"></i>' + esc(t().spy) + " <b>" + fmt(p.spy_pct) + "</b></span>" +
        (typeof p.ibov_pct === "number" ? '<span><i style="background:' + C_IBV + '"></i>' + esc(t().ibov) + " <b>" + fmt(p.ibov_pct) + "</b></span>" : "") +
        (typeof p.cdi_pct === "number" ? '<span><i style="background:' + C_CDI + '"></i>' + esc(t().cdi) + " <b>" + fmt(p.cdi_pct) + "</b></span>" : "");
      tip.hidden = false;
      var left = px / W * r.width;
      tip.style.left = Math.max(0, Math.min(r.width - tip.offsetWidth, left - tip.offsetWidth / 2)) + "px";
    }
    function hide() { g.style.display = "none"; tip.hidden = true; }
    hit.addEventListener("mousemove", show); hit.addEventListener("mouseleave", hide);
    hit.addEventListener("touchstart", show, { passive: true }); hit.addEventListener("touchmove", show, { passive: true });
    hit.addEventListener("touchend", hide);
  }

  function render() {
    var root = document.getElementById("bench-root");
    if (!root) return;
    if (failed) { root.innerHTML = '<p class="perf-empty">' + esc(t().unavailable) + "</p>"; return; }
    if (!data || !Array.isArray(data.series) || data.series.length < 2) return;
    var s = data.series, last = s[s.length - 1], gap = last.account_pct - last.spy_pct, D = dims(), B3 = hasB(s), CD = hasC(s);
    var md = data.method || {};
    var mt = function (k) { return lang() === "en" ? (METHOD_EN[k] || md[k]) : (METHOD_PT[k] || md[k]); };
    var rows = ["account", "flows", "adjustments", "spy", "ibov", "cdi"].filter(function (k) { return md[k]; })
      .map(function (k) { return "<p><strong>" + esc(t().m[k]) + ":</strong> " + esc(mt(k)) + "</p>"; }).join("");
    var ends = {}; s.forEach(function (p) { ends[p.date.slice(0, 7)] = p; });
    var trows = Object.keys(ends).sort().map(function (m) {
      var p = ends[m];
      return "<tr><th scope=\"row\">" + esc(fmtDay(p.date)) + "</th><td>" + fmt(p.account_pct) + "</td><td>" + fmt(p.spy_pct) + "</td>" + (B3 ? "<td>" + fmt(p.ibov_pct) + "</td>" : "") + (CD ? "<td>" + fmt(p.cdi_pct) + "</td>" : "") + "</tr>";
    }).join("");
    root.innerHTML =
      '<div class="card bm-card">' +
        '<p class="perf-kicker">' + esc(B3 ? (CD ? t().kickerAll : t().kickerB3) : t().kicker) + "</p>" +
        '<div class="bm-legend">' +
          '<span><i style="background:' + C_ACC + '"></i>' + esc(t().acc) + " <b>" + fmt(last.account_pct) + "</b></span>" +
          '<span><i style="background:' + C_SPY + '"></i>' + esc(t().spy) + " <b>" + fmt(last.spy_pct) + "</b></span>" +
          (B3 ? '<span><i style="background:' + C_IBV + '"></i>' + esc(t().ibov) + " <b>" + fmt(last.ibov_pct) + "</b></span>" : "") +
          (CD ? '<span><i style="background:' + C_CDI + '"></i>' + esc(t().cdi) + " <b>" + fmt(last.cdi_pct) + "</b></span>" : "") +
          '<span class="bm-gap">' + esc(fmtPts(gap) + " " + (gap >= 0 ? t().ahead : t().behind)) + " · " + esc(t().until + " " + fmtDay(last.date)) + "</span>" +
        "</div>" +
        '<div class="bm-wrap">' + chart(s, D) + '<div class="bm-tip" hidden></div></div>' +
        '<p class="perf-sub">' + esc(t().sub + (B3 ? t().subB3 : "") + (CD ? t().subCDI : "")) + "</p>" +
        (data.adjusted_days ? '<p class="perf-sub bm-pause"><em>' + esc(t().pause) + "</em></p>" : "") +
        '<details class="perf-method"><summary>' + esc(t().table) + "</summary>" +
          '<div class="ins-tablewrap"><table class="ins-table bm-table"><thead><tr><th>' + esc(t().month) + "</th><th>" + esc(t().acc) + "</th><th>" + esc(t().spy) + "</th>" + (B3 ? "<th>" + esc(t().ibov) + "</th>" : "") + (CD ? "<th>" + esc(t().cdi) + "</th>" : "") + "</tr></thead><tbody>" + trows + "</tbody></table></div>" +
          (function () {
            var bits = [];
            if (data.last_updated) bits.push(t().updated + " " + fmtUpdated(data.last_updated) + ".");
            if (data.scope) bits.push(t().source + ": " + data.scope);
            bits.push(t().methodLabel + ": " + t().sub + (B3 ? t().subB3 : "") + (CD ? t().subCDI : ""));
            return '<p class="tr-audit"><strong>' + esc(t().audit) + "</strong> " + esc(bits.join(" ")) +
              "</p>";
          })() +
        "</details>" +
      "</div>";
    wire(root, s, D);
    lastSmall = D.small; lastW = D.W;
    var wr = root.querySelector(".bm-wrap");
    if (wr && Math.abs(wr.clientWidth - D.W) > 8 && !again) { again = true; render(); again = false; }
  }
  var lastSmall = null, lastW = 0, again = false, rzT = null;
  window.addEventListener("resize", function () {
    clearTimeout(rzT);
    rzT = setTimeout(function () { if (data && Math.abs(dims().W - lastW) > 8) render(); }, 120);
  });

  document.addEventListener("langchange", render);
  document.addEventListener("perfrendered", render);
  // número ao lado da foto = retorno sobre margem no ano (pedido do Rafael 21/12/2026); sem o arquivo, mostra a conta inteira
  fetch("data/performance.json?t=" + Date.now(), { cache: "no-store" })
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(function (j) { var v = j && j.ytd_return_on_margin_pct; if (typeof v === "number" && isFinite(v)) { MARG = v; if (data) render(); } })
    .catch(function () {});
  fetch("data/benchmark.json?t=" + Date.now(), { cache: "no-store" })
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(function (j) { data = j; render(); })
    .catch(function () { failed = true; render(); });
})();
