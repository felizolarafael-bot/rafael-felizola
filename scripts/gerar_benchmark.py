#!/usr/bin/env python3
"""Gera data/benchmark.json do site: retorno acumulado no ano da CONTA INTEIRA contra o SPY.

  py -3 gerar_benchmark.py --api    baixa o NAV oficial do SPY (State Street) e os dividendos (tastytrade) e gera
  py -3 gerar_benchmark.py          gera com os arquivos já salvos (sem internet)

Conta inteira (só dados oficiais da tastytrade, os mesmos do gerar_performance.py):
  patrimônio de fim de dia = net-liquidating-value dos balance-snapshots EOD (TT Journal\\margem_eod.json)
  ponto de partida         = snapshot EOD do último dia útil do ano anterior (TT Journal\\base_eod_<ano>.json)
  retorno do dia           = (patrimônio de hoje − dinheiro que entrou ou saiu) ÷ patrimônio de ontem − 1
  dinheiro de fora         = depósitos, saques, estornos e tarifas de transferência (TT Journal\\tx_raw.json);
                             cada um conta no dia em que entrou no saldo (data de lançamento, created-at)
  dias neutros (AJUSTES)   = dias em que o patrimônio mudou por acordo com a corretora, não por operação:
                             a variação inteira do dia conta como dinheiro de fora (retorno zero)
  acumulado                = produto dos retornos diários (retorno ponderado pelo tempo)

SPY (retorno total):
  NAV diário oficial da State Street (navhist-us-en-spy.xlsx), dividendos reinvestidos na data ex
  (dividendos pela tastytrade, /market-metrics/historic-corporate-events/dividends/SPY)

Ibovespa (B3) em DÓLAR (pedido do Rafael, 09/12/2026): fechamento diário do índice ^BVSP dividido pelo dólar do dia
  (BRL=X, reais por dólar), os dois do Yahoo Finance (endpoint v8/finance/chart); o Ibovespa é índice de retorno
  total (dividendos reinvestidos). Dias sem pregão (na B3 ou no câmbio) repetem o último valor. Se o download falhar,
  usa o arquivo salvo (ibov_hist.json); sem arquivo ou sem o dólar, a linha não é gerada (nunca mostra em reais).

Só porcentagens vão para o site. Sem dado, não grava. Fluxo: benchmark.new.json → validação → benchmark.json.
Log: benchmark.log na pasta TT Journal (separado do rendimentos.log, para não travar a publicação dos rendimentos).
"""
import argparse, bisect, datetime as dt, io, json, math, os, re, sys, urllib.request, zipfile
import xml.etree.ElementTree as ET

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, AQUI)
import gerar_performance as gp   # mesmo acesso à API (somente leitura), conta, fuso e pastas

URL_NAV = "https://www.ssga.com/us/en/intermediary/library-content/products/fund-data/etfs/us/navhist-us-en-spy.xlsx"

# Eventos do acordo com a corretora em 2026 (decisão do Rafael em 06/11/2026: tudo como dinheiro de fora).
AJUSTES = {
    "2026-07-27": "a corretora fechou 11 posições e transferiu o resultado para a conta interna 5WT00101",
    "2026-08-31": "crédito da corretora sem transação na conta (devolução ligada ao fechamento de 27/07)",
}
# Descrições de dinheiro de fora que a tasty não marca como Deposit/Withdrawal
FORA = ("REVERSE ACH DEPOSIT", "ACH REVERSAL FEE", "DOMESTIC WIRE FEE", "INTERNATIONAL WIRE FEE", "WIRE FEE",
        "Stablecoin Transfer Reversal", "SETTLEMENT AGREEMENT", "COURTESY CREDIT")


# ---------------------------------------------------------------- conta inteira
def base_eod(journal, ano, api=None):
    caminho = os.path.join(journal, f"base_eod_{ano - 1}.json")
    if not os.path.exists(caminho):
        if api is None:
            raise RuntimeError(f"falta {os.path.basename(caminho)} (rode com --api uma vez)")
        dia = dt.date(ano - 1, 12, 31)
        while dia.weekday() >= 5:
            dia -= dt.timedelta(days=1)
        d = api.req("GET", f"/accounts/{gp.CONTA}/balance-snapshots?snapshot-date={dia.isoformat()}&time-of-day=EOD")
        itens = (d.get("data") or {}).get("items") or []
        if not itens:
            raise RuntimeError(f"a API não devolveu o snapshot EOD de {dia}")
        s = itens[0]
        with open(caminho, "w", encoding="utf-8") as fh:
            json.dump({"snapshot-date": s.get("snapshot-date", dia.isoformat()),
                       "net-liquidating-value": s["net-liquidating-value"], "fonte": "tastytrade balance-snapshots EOD"}, fh)
    with open(caminho, encoding="utf-8") as fh:
        b = json.load(fh)
    return b["snapshot-date"], float(b["net-liquidating-value"])


def eh_fora(x):
    if x.get("transaction-type") != "Money Movement":
        return False
    if x.get("transaction-sub-type") in ("Deposit", "Withdrawal"):
        return True
    return str(x.get("description", "")).startswith(FORA)


def curva_conta(journal, ano, api=None):
    with open(os.path.join(journal, "margem_eod.json"), encoding="utf-8") as fh:
        snaps = json.load(fh)["items"]
    pl = {}
    for s in snaps:
        d = s.get("snapshot-date", "")
        if d.startswith(str(ano)) and s.get("time-of-day") == "EOD" and s.get("net-liquidating-value") not in (None, ""):
            pl[d] = float(s["net-liquidating-value"])
    if len(pl) < 2:
        raise RuntimeError("poucos snapshots EOD do ano no margem_eod.json")
    d0, v0 = base_eod(journal, ano, api)
    pl[d0] = v0
    dias = sorted(pl)
    with open(os.path.join(journal, "tx_raw.json"), encoding="utf-8") as fh:
        tx = json.load(fh)["items"]
    fluxo, lista = {}, []
    for x in tx:
        if not eh_fora(x) or str(x.get("transaction-date", "")) < f"{ano}-01-01":
            continue
        v = float(x["net-value"]) * (1 if x.get("net-value-effect") == "Credit" else -1)
        lanc = str(x.get("created-at") or x["executed-at"])[:10]
        j = bisect.bisect_left(dias, lanc)
        if j >= len(dias):
            continue   # ainda não apareceu em nenhum snapshot
        fluxo[dias[j]] = fluxo.get(dias[j], 0.0) + v
        lista.append(dias[j])
    idx, serie = 1.0, [(d0, 0.0)]
    for i in range(1, len(dias)):
        d, p = dias[i], dias[i - 1]
        r = 0.0 if d in AJUSTES else (pl[d] - fluxo.get(d, 0.0)) / pl[p] - 1
        idx *= 1 + r
        serie.append((d, (idx - 1) * 100))
    return serie, len(set(lista))


# ---------------------------------------------------------------- SPY (NAV oficial + dividendos)
def ler_xlsx(bruto):
    """Lê a primeira planilha de um .xlsx só com a biblioteca padrão. Devolve lista de linhas (valores em texto)."""
    z = zipfile.ZipFile(io.BytesIO(bruto))
    ns = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
    comp = []
    if "xl/sharedStrings.xml" in z.namelist():
        for si in ET.fromstring(z.read("xl/sharedStrings.xml")).findall("m:si", ns):
            comp.append("".join(t.text or "" for t in si.iter("{%s}t" % ns["m"])))
    folha = sorted(n for n in z.namelist() if re.match(r"xl/worksheets/sheet\d+\.xml$", n))[0]
    linhas = []
    for row in ET.fromstring(z.read(folha)).iter("{%s}row" % ns["m"]):
        cel = {}
        for c in row.findall("m:c", ns):
            col = re.sub(r"\d", "", c.get("r", ""))
            v = c.find("m:v", ns)
            if c.get("t") == "inlineStr":
                txt = "".join(t.text or "" for t in c.iter("{%s}t" % ns["m"]))
            elif v is None:
                continue
            elif c.get("t") == "s":
                txt = comp[int(v.text)]
            else:
                txt = v.text
            cel[col] = txt
        if cel:
            linhas.append([cel[k] for k in sorted(cel, key=lambda k: (len(k), k))])
    return linhas


def data_iso(txt):
    txt = str(txt).strip()
    for f in ("%d-%b-%Y", "%m/%d/%Y", "%Y-%m-%d", "%d/%m/%Y", "%b %d, %Y"):
        try:
            return dt.datetime.strptime(txt, f).date().isoformat()
        except ValueError:
            pass
    try:   # número de série do Excel
        n = float(txt)
        if 20000 < n < 80000:
            return (dt.date(1899, 12, 30) + dt.timedelta(days=int(n))).isoformat()
    except ValueError:
        pass
    return None


def navs_spy(bruto):
    linhas = ler_xlsx(bruto)
    cab = next((i for i, l in enumerate(linhas)
                if any(str(c).strip().lower() == "date" for c in l) and any(str(c).strip().lower() == "nav" for c in l)), None)
    if cab is None:
        raise RuntimeError("arquivo da State Street sem as colunas Date e NAV")
    h = [str(c).strip().lower() for c in linhas[cab]]
    i_d, i_n = h.index("date"), h.index("nav")
    nav = {}
    for l in linhas[cab + 1:]:
        if len(l) <= max(i_d, i_n):
            continue
        d = data_iso(l[i_d])
        try:
            v = float(str(l[i_n]).replace(",", ""))
        except ValueError:
            continue
        if d and v > 0:
            nav[d] = v
    if len(nav) < 20:
        raise RuntimeError("arquivo da State Street com poucos dias de NAV")
    return nav


def baixar_spy(journal, api):
    r = urllib.request.Request(URL_NAV, headers={"User-Agent": "Mozilla/5.0 (my-site-benchmark)"})
    with urllib.request.urlopen(r, timeout=60) as resp:
        bruto = resp.read()
    navs_spy(bruto)   # confere antes de gravar
    with open(os.path.join(journal, "spy_navhist.xlsx"), "wb") as fh:
        fh.write(bruto)
    d = api.req("GET", "/market-metrics/historic-corporate-events/dividends/SPY")
    itens = (d.get("data") or {}).get("items") or []
    with open(os.path.join(journal, "spy_dividendos.json"), "w", encoding="utf-8") as fh:
        json.dump({"items": itens, "fonte": "tastytrade historic-corporate-events/dividends/SPY"}, fh)


URL_YAHOO = "https://query1.finance.yahoo.com/v8/finance/chart/{sym}?period1={p1}&period2={p2}&interval=1d&events=history"


def fechamentos_ibov(bruto):
    """Lê a resposta do Yahoo e devolve {data: fechamento}. Levanta erro se vier vazio ou estranho."""
    r = json.loads(bruto)["chart"]["result"][0]
    off = int((r.get("meta") or {}).get("gmtoffset") or 0)
    ts = r["timestamp"]
    cl = r["indicators"]["quote"][0]["close"]
    out = {}
    for t, c in zip(ts, cl):
        if c is None or not math.isfinite(c) or c <= 0:
            continue
        out[(dt.datetime(1970, 1, 1) + dt.timedelta(seconds=t + off)).date().isoformat()] = float(c)
    if len(out) < 20:
        raise RuntimeError("Ibovespa: poucos fechamentos na resposta")
    return out


def _yahoo(sym, ano):
    p1 = int(dt.datetime(ano - 1, 12, 15, tzinfo=dt.timezone.utc).timestamp())
    p2 = int(dt.datetime.now(dt.timezone.utc).timestamp()) + 86400
    r = urllib.request.Request(URL_YAHOO.format(sym=sym, p1=p1, p2=p2), headers={"User-Agent": "Mozilla/5.0 (my-site-benchmark)"})
    with urllib.request.urlopen(r, timeout=60) as resp:
        return fechamentos_ibov(resp.read())   # confere antes de gravar


def baixar_ibov(journal, ano):
    ibov = _yahoo("%5EBVSP", ano)
    cambio = _yahoo("BRL%3DX", ano)   # reais por dólar
    if not all(1 < v < 20 for v in cambio.values()):
        raise RuntimeError("câmbio fora do razoável")
    with open(os.path.join(journal, "ibov_hist.json"), "w", encoding="utf-8") as fh:
        json.dump({"items": [{"date": d, "close": c} for d, c in sorted(ibov.items())],
                   "usdbrl": [{"date": d, "close": c} for d, c in sorted(cambio.items())],
                   "fonte": "Yahoo Finance ^BVSP e BRL=X"}, fh)


def curva_ibov(journal, d0, dias):
    """Retorno acumulado do Ibovespa EM DÓLAR (índice ÷ reais por dólar) desde d0, para cada dia da conta.
    None se falta o arquivo, o índice ou o câmbio."""
    caminho = os.path.join(journal, "ibov_hist.json")
    if not os.path.exists(caminho):
        return None
    with open(caminho, encoding="utf-8") as fh:
        j = json.load(fh)
    if not j.get("usdbrl"):
        return None
    ind = {x["date"]: x["close"] for x in j["items"]}
    cam = {x["date"]: x["close"] for x in j["usdbrl"]}
    di, dc = sorted(ind), sorted(cam)
    def ate(m, ds, d):   # último valor em ou antes de d
        i = bisect.bisect_right(ds, d) - 1
        return m[ds[i]] if i >= 0 else None
    def nivel(d):
        a, c = ate(ind, di, d), ate(cam, dc, d)
        return None if a is None or c is None else a / c
    base = nivel(d0)
    if base is None:
        return None
    out = {}
    for d in dias:
        n = nivel(d)
        if n is None:
            return None
        out[d] = (n / base - 1) * 100
    return out


URL_CDI = "https://api.bcb.gov.br/dados/serie/bcdata.sgs.12/dados?formato=json&dataInicial={i}&dataFinal={f}"


def taxas_cdi(bruto):
    """Lê a resposta do Banco Central (série 12, CDI em % ao dia) e devolve {data: taxa em %}. Erro se vier vazia ou estranha."""
    out = {}
    for x in json.loads(bruto):
        d, m, a = x["data"].split("/")
        v = float(str(x["valor"]).replace(",", "."))
        if not (0 <= v < 1):   # CDI diário real fica perto de 0,05%
            raise RuntimeError("CDI diário fora do razoável")
        out[f"{a}-{m}-{d}"] = v
    if len(out) < 20:
        raise RuntimeError("CDI: poucas taxas na resposta")
    return out


def baixar_cdi(journal, ano):
    ini = dt.date(ano - 1, 12, 15).strftime("%d/%m/%Y")
    fim = (dt.datetime.now(dt.timezone.utc).date() + dt.timedelta(days=1)).strftime("%d/%m/%Y")
    r = urllib.request.Request(URL_CDI.format(i=ini, f=fim), headers={"User-Agent": "Mozilla/5.0 (my-site-benchmark)"})
    with urllib.request.urlopen(r, timeout=60) as resp:
        taxas = taxas_cdi(resp.read())   # confere antes de gravar
    with open(os.path.join(journal, "cdi_hist.json"), "w", encoding="utf-8") as fh:
        json.dump({"items": [{"date": d, "rate": v} for d, v in sorted(taxas.items())],
                   "fonte": "Banco Central do Brasil, SGS série 12 (CDI, % ao dia)"}, fh)


def curva_cdi(journal, d0, dias):
    """Retorno acumulado dos juros brasileiros (CDI) EM DÓLAR desde d0, para cada dia da conta:
    CDI acumulado em reais ÷ variação do dólar (reais por dólar). Dias sem taxa repetem o último valor.
    None se falta o arquivo do CDI ou o câmbio."""
    c_cdi, c_ibov = os.path.join(journal, "cdi_hist.json"), os.path.join(journal, "ibov_hist.json")
    if not (os.path.exists(c_cdi) and os.path.exists(c_ibov)):
        return None
    with open(c_cdi, encoding="utf-8") as fh:
        taxas = {x["date"]: x["rate"] for x in json.load(fh)["items"]}
    with open(c_ibov, encoding="utf-8") as fh:
        j = json.load(fh)
    if not j.get("usdbrl"):
        return None
    cam = {x["date"]: x["close"] for x in j["usdbrl"]}
    dc = sorted(cam)
    def dolar(d):   # último câmbio em ou antes de d
        i = bisect.bisect_right(dc, d) - 1
        return cam[dc[i]] if i >= 0 else None
    c0 = dolar(d0)
    if c0 is None:
        return None
    ds = sorted(k for k in taxas if k > d0)
    out, idx, j2 = {}, 1.0, 0
    for d in sorted(dias):
        while j2 < len(ds) and ds[j2] <= d:
            idx *= 1 + taxas[ds[j2]] / 100
            j2 += 1
        c = dolar(d)
        if c is None:
            return None
        out[d] = (idx * c0 / c - 1) * 100
    return out


def curva_spy(journal, d0, dias):
    with open(os.path.join(journal, "spy_navhist.xlsx"), "rb") as fh:
        nav = navs_spy(fh.read())
    with open(os.path.join(journal, "spy_dividendos.json"), encoding="utf-8") as fh:
        div = {str(x["occurred-date"])[:10]: float(x["amount"]) for x in json.load(fh)["items"]}
    if d0 not in nav:
        raise RuntimeError(f"sem NAV do SPY em {d0}")
    datas = sorted(k for k in nav if k >= d0)
    idx, acum = 1.0, {d0: 0.0}
    for p, d in zip(datas, datas[1:]):
        idx *= (nav[d] + div.get(d, 0.0)) / nav[p]
        acum[d] = (idx - 1) * 100
    return acum, max(datas)


# ---------------------------------------------------------------- arquivo do site
def minimo_de_dias(dias_da_conta):
    """SITE-035: no meio do ano exige 20 dias em comum com o SPY; no começo do ano, os que existem (no mínimo 2)."""
    return max(2, min(20, dias_da_conta - 1))


def ano_do_benchmark(journal):
    """SITE-035: o mesmo ano dos Rendimentos (gp.ano_dos_dados sobre os fechamentos diários da conta)."""
    with open(os.path.join(journal, "margem_eod.json"), encoding="utf-8") as fh:
        snaps = json.load(fh)["items"]
    datas = [s.get("snapshot-date", "") for s in snaps if s.get("time-of-day") == "EOD" and s.get("net-liquidating-value") not in (None, "")]
    ano = gp.ano_dos_dados(datas)
    return int(ano) if ano else dt.datetime.now(gp.FUSO).year


def gerar(journal, api=None):
    conta, nfluxos = curva_conta(journal, ano_do_benchmark(journal), api)
    d0 = conta[0][0]
    spy, fim_spy = curva_spy(journal, d0, [d for d, _ in conta])
    serie = [{"date": d, "account_pct": round(c, 2), "spy_pct": round(spy[d], 2)} for d, c in conta if d in spy]
    ibov = curva_ibov(journal, d0, [p["date"] for p in serie])
    if ibov:
        for p in serie:
            p["ibov_pct"] = round(ibov[p["date"]], 2)
    cdi = curva_cdi(journal, d0, [p["date"] for p in serie])
    if cdi:
        for p in serie:
            p["cdi_pct"] = round(cdi[p["date"]], 2)
    if len(serie) < minimo_de_dias(len(conta)):
        raise RuntimeError("poucos dias em comum entre a conta e o SPY")
    for p in serie:
        if not all(math.isfinite(p[k]) for k in ("account_pct", "spy_pct", "ibov_pct", "cdi_pct") if k in p):
            raise RuntimeError("valor inválido na série")
    return {
        "scope": "Retorno acumulado no ano da conta inteira contra o SPY, a B3 (Ibovespa em dólar) e os juros brasileiros (CDI em dólar). Só porcentagens.",
        "period": {"start": serie[0]["date"], "end": serie[-1]["date"]},
        "ytd_account_pct": serie[-1]["account_pct"],
        "ytd_spy_pct": serie[-1]["spy_pct"],
        "series": serie,
        "method": {
            "account": "Patrimônio de fim de dia da conta (net liquidating value, snapshots oficiais da corretora). "
                       "Retorno do dia = (patrimônio de hoje − depósitos e saques do dia) ÷ patrimônio de ontem − 1; "
                       "os dias são encadeados (retorno ponderado pelo tempo). Inclui posições abertas, juros e taxas.",
            "flows": "Depósitos, saques, estornos e tarifas de transferência não contam como rendimento.",
            "adjustments": "Em 27/07 e 31/08/2026 o patrimônio mudou por um acordo com a corretora, e não por operações; "
                           "esses dias contam com retorno zero, e o valor do acordo (03/09) entra como dinheiro de fora.",
            "spy": "SPY com dividendos reinvestidos: NAV diário oficial publicado pela State Street e dividendos na data ex.",
            **({"ibov": "B3 (índice Ibovespa) em dólar: fechamento diário do índice dividido pelo dólar do dia (reais por dólar), para comparar na mesma moeda da conta e do SPY. Índice de retorno total (dividendos reinvestidos). Dias sem pregão repetem o último valor."} if "ibov_pct" in serie[0] else {}),
            **({"cdi": "Juros brasileiros (CDI) em dólar: CDI diário oficial do Banco Central acumulado em reais, dividido pela variação do dólar (reais por dólar) no mesmo período, para comparar na mesma moeda da conta e do SPY. Dias sem taxa repetem o último valor."} if "cdi_pct" in serie[0] else {}),
            "difference": "Este é o retorno sobre o patrimônio inteiro. O número do cartão No ano é sobre a margem utilizada e só de trades fechados; por isso os dois são diferentes.",
        },
        "adjusted_days": sorted(AJUSTES),
        "external_flow_days": nfluxos,
        "last_updated": dt.datetime.now(gp.FUSO).replace(microsecond=0).isoformat(),
    }


def validar(d):
    erros = []
    s = d.get("series") or []
    if len(s) < 20:
        erros.append("série curta")
    datas = [p["date"] for p in s]
    if datas != sorted(datas) or len(set(datas)) != len(datas):
        erros.append("datas fora de ordem ou repetidas")
    if s and (s[0]["account_pct"] != 0 or s[0]["spy_pct"] != 0):
        erros.append("a série não começa em zero")
    for p in s:
        if not (-100 < p["account_pct"] < 2000 and -100 < p["spy_pct"] < 200):
            erros.append(f"valor fora do razoável em {p['date']}"); break
    if any("ibov_pct" in p for p in s):
        if not all("ibov_pct" in p for p in s):
            erros.append("Ibovespa faltando em alguns dias")
        elif any(not (-100 < p["ibov_pct"] < 200) for p in s):
            erros.append("Ibovespa fora do razoável")
        elif s[0]["ibov_pct"] != 0:
            erros.append("o Ibovespa não começa em zero")
    if any("cdi_pct" in p for p in s):
        if not all("cdi_pct" in p for p in s):
            erros.append("CDI faltando em alguns dias")
        elif any(not (-100 < p["cdi_pct"] < 200) for p in s):
            erros.append("CDI fora do razoável")
        elif s[0]["cdi_pct"] != 0:
            erros.append("o CDI não começa em zero")
    texto = json.dumps(d, ensure_ascii=False)
    if re.search(r"\$|US\$|net-liquidating-value\"\s*:", texto):
        erros.append("arquivo contém valor em dólar")
    return erros


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--api", action="store_true", help="baixar NAV do SPY e dividendos antes de gerar")
    ap.add_argument("--journal", default=gp.pasta_journal())
    ap.add_argument("--site", default=os.path.join(gp.RAIZ, "My Site"))
    a = ap.parse_args()
    log = os.path.join(a.journal, "benchmark.log")

    def registrar(msg):
        with open(log, "a", encoding="utf-8") as fh:
            fh.write(f"{dt.datetime.now(gp.FUSO):%Y-%m-%d %H:%M}  {msg}\n")
        print(msg)

    novo = os.path.join(a.site, "data", "benchmark.new.json")
    try:
        api = gp.Api() if a.api else None
        if api:
            baixar_spy(a.journal, api)
            try:
                baixar_ibov(a.journal, ano_do_benchmark(a.journal))
            except Exception as e:   # sem Ibovespa novo, usa o arquivo salvo; não derruba o SPY nem a conta
                registrar(f"AVISO  Ibovespa não baixou ({type(e).__name__}: {e}); usando o arquivo salvo, se houver")
            try:
                baixar_cdi(a.journal, ano_do_benchmark(a.journal))
            except Exception as e:   # sem CDI novo, usa o arquivo salvo; não derruba o resto
                registrar(f"AVISO  CDI não baixou ({type(e).__name__}: {e}); usando o arquivo salvo, se houver")
        d = gerar(a.journal, api)
        erros = validar(d)
        if erros:
            raise RuntimeError("validação recusou: " + "; ".join(erros))
        with open(novo, "w", encoding="utf-8") as fh:
            json.dump(d, fh, ensure_ascii=False, indent=1)
        os.replace(novo, os.path.join(a.site, "data", "benchmark.json"))
        registrar(f"OK  até {d['period']['end']} · conta {d['ytd_account_pct']}% · SPY {d['ytd_spy_pct']}%"
                  + (f" · Ibovespa {d['series'][-1]['ibov_pct']}%" if "ibov_pct" in d["series"][-1] else " · sem Ibovespa")
                  + (f" · CDI {d['series'][-1]['cdi_pct']}%" if "cdi_pct" in d["series"][-1] else " · sem CDI")
                  + f" · {len(d['series'])} dias")
    except BaseException as e:
        if os.path.exists(novo):
            os.remove(novo)
        registrar(f"ERRO  {type(e).__name__}: {e}")
        sys.exit(1)


if __name__ == "__main__":
    main()
