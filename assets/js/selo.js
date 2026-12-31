// Selo de data (SITE-022, 23/12/2026): cada seção com dados mostra até quando eles vão e fica em destaque
// se passar de 2 dias úteis sem atualizar. Pedido do Rafael depois que o site ficou 3 dias parado sem aviso.
// Só lê as datas dos arquivos públicos (nada da conta) e não muda nenhum número.
(function () {
  "use strict";
  var FAROL_NUVEM = "https://raw.githubusercontent.com/felizolarafael-bot/rafael-felizola/farol-dados/farol.json";
  var T = {
    pt: { ate: "Dados até", atualizado: "Atualizado em", velho: "atrasado", tip: "Passou de 2 dias úteis sem atualizar." },
    en: { ate: "Data through", atualizado: "Updated", velho: "delayed", tip: "More than 2 business days without an update." }
  };
  var datas = {};   // seção -> {d: "AAAA-MM-DD", tipo: "ate" | "atualizado"}

  function lang() { return (document.documentElement.lang || "pt").indexOf("pt") === 0 ? "pt" : "en"; }
  function hojeFortaleza() { return new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10); }
  // dias úteis (seg a sex) depois de d até hoje, contando hoje. SITE-027 (31/12/2026): pula os dias de bolsa
  // fechada (fechados = lista ou Set de "AAAA-MM-DD", vindos de data/agenda-eua.json). Pregão reduzido conta.
  var FECHADOS = new Set();
  function diasUteis(d, hoje, fechados) {
    var f = fechados instanceof Set ? fechados : new Set(fechados || []);
    var a = new Date(d + "T12:00:00Z"), b = new Date(hoje + "T12:00:00Z"), n = 0;
    while (a < b) {
      a.setUTCDate(a.getUTCDate() + 1);
      var w = a.getUTCDay();
      if (w !== 0 && w !== 6 && !f.has(a.toISOString().slice(0, 10))) n++;
    }
    return n;
  }
  function br(d) { var p = d.split("-"); return lang() === "pt" ? p[2] + "/" + p[1] + "/" + p[0] : p[1] + "/" + p[2] + "/" + p[0]; }
  function dia(iso) {   // data em Fortaleza de um carimbo ISO, ou a própria data
    if (!iso) return null;
    if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
    var t = Date.parse(iso); return isFinite(t) ? new Date(t - 3 * 3600 * 1000).toISOString().slice(0, 10) : null;
  }

  function pintar() {
    var t = T[lang()], hoje = hojeFortaleza();
    Object.keys(datas).forEach(function (sec) {
      var info = datas[sec], head = document.querySelector("#" + sec + " .section-header");
      if (!head || !info.d) return;
      var p = head.querySelector(".selo");
      if (!p) { p = document.createElement("p"); p.className = "selo"; head.appendChild(p); }
      var velho = diasUteis(info.d, hoje, FECHADOS) > 2;
      p.classList.toggle("selo-velho", velho);
      p.textContent = t[info.tipo] + " " + br(info.d) + (info.hora ? ", " + info.hora : "") + (velho ? " · " + t.velho : "");
      if (velho) p.title = t.tip; else p.removeAttribute("title");
    });
  }
  function hora(iso) { var t = Date.parse(iso); return isFinite(t) ? new Date(t - 3 * 3600 * 1000).toISOString().slice(11, 16) : ""; }
  function pegar(url) { return fetch(url, { cache: "no-store" }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }); }

  Promise.all([pegar("data/performance.json"), pegar("data/benchmark.json"), pegar("data/trades-fechados.json"),
               pegar("data/farol.json"), pegar(FAROL_NUVEM + "?t=" + Math.floor(Date.now() / 600000)),
               pegar("data/agenda-eua.json")]).then(function (r) {
    var perf = r[0], bench = r[1], trades = r[2], f1 = r[3], f2 = r[4], ag = r[5];
    if (ag && Array.isArray(ag.events)) ag.events.forEach(function (e) { if (e && e.k === "closed" && e.t) FECHADOS.add(String(e.t).slice(0, 10)); });
    var fim = [perf && perf.period && perf.period.end, bench && bench.period && bench.period.end].filter(Boolean).sort()[0];
    if (fim) datas.performance = { d: fim, tipo: "ate" };
    if (trades && trades.last_updated) datas.trades = { d: dia(trades.last_updated), tipo: "atualizado" };
    var g = [f1 && f1.generated_at, f2 && f2.generated_at].filter(Boolean).sort(function (a, b) { return Date.parse(b) - Date.parse(a); })[0];
    if (g) datas.farol = { d: dia(g), tipo: "atualizado", hora: hora(g) };   // SITE-023: com a hora (o Farol muda de hora em hora)
    pintar();
  });
  document.addEventListener("langchange", pintar);
  window.__selo = { diasUteis: diasUteis };   // usado pelo teste
})();
