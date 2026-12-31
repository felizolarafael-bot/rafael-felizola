#!/usr/bin/env python3
"""Gera data/farol.json para a seção Farol do site (pedido do Rafael 23/12/2026: trocar o Calendário pelo Farol).

O Farol no Claude busca os dados no TradingView, que o visitante do site não tem. Aqui os mesmos números vêm de
fontes públicas e o site faz a conta no navegador (assets/js/farol.js), igual à página do Claude:
  - cotações do dia e do mês: Yahoo Finance (gráfico diário);
  - marcadores de inflação, crescimento e liquidez: direto das fontes oficiais (SITE-021, 23/12/2026):
      BLS (CPI cheio, núcleo, payroll), Tesouro dos EUA (TGA no Daily Treasury Statement; inflação implícita
      de 10 anos = título nominal menos título real, curvas diárias do Tesouro) e Fed de Nova York (SOFR, Fed
      Funds efetivo, repo do Fed). Produção industrial, M2 e seguro-desemprego seguem no FRED, só no PC.
      Se a fonte oficial falhar, o PC tenta o FRED para o mesmo marcador; na nuvem fica o último valor.
Só preços de mercado e indicadores públicos. Nada da conta do Rafael.

Uso:  py -3 gerar_farol.py [--saida CAMINHO]
Padrão: ..\\data\\farol.json (pasta do site). Grava só se passar na conferência; se uma fonte falhar,
mantém o valor anterior daquele item (o arquivo anterior serve de base). Uma linha em farol.log.
"""
import argparse
import csv
import datetime as dt
import io
import json
import math
import os
import re
import sys
import urllib.request
import zipfile

AQUI = os.path.dirname(os.path.abspath(__file__))
SAIDA_PADRAO = os.path.join(os.path.dirname(AQUI), "data", "farol.json")
LOG = os.path.join(AQUI, "farol.log")
UA = {"User-Agent": "Mozilla/5.0 (my-site-farol)"}

# id curto do site -> símbolo no Yahoo (no Claude o Farol usa o TradingView: ES1!, NQ1!, VIX, SX5E...)
# ids sem "usd" no nome: a conferência do site (validate_data.py) recusa campos com essa palavra.
YAHOO = {
    "es": "ES=F", "nq": "NQ=F", "vix": "^VIX",
    "sx5e": "^STOXX50E", "n225": "^N225", "hsi": "^HSI",
    "brent": "BZ=F", "cobre": "HG=F",
    "ouro": "GC=F", "dxy": "DX-Y.NYB", "jpy": "JPY=X", "chf": "CHF=X",
    "btc": "BTC-USD", "move": "^MOVE",
    "ibov": "^BVSP", "brl": "BRL=X",
}
URL_YAHOO = "https://query1.finance.yahoo.com/v8/finance/chart/{s}?range=3mo&interval=1d"

# série do FRED -> multiplicador para a mesma unidade da página do Claude
FRED = {
    "CPIAUCNS": 1, "CPILFENS": 1, "T10YIE": 1, "INDPRO": 1, "PAYEMS": 1, "ICSA": 1,
    "WDTGAL": 1e6,      # FRED: milhões -> unidade
    "SOFR": 1, "EFFR": 1,
    "RPONTTLD": 1e9,    # FRED: bilhões -> unidade
    "M2SL": 1,
}
DIARIAS = {"T10YIE": 200, "SOFR": 15, "EFFR": 15, "RPONTTLD": 10}
URL_FRED = "https://fred.stlouisfed.org/graph/fredgraph.csv?id={s}&cosd={d}"
# SITE-029 (31/12/2026): API oficial do FRED, com chave gratuita na variável FRED_API_KEY (segredo do GitHub / Windows).
# Usada para o que as fontes oficiais não cobrem (seguro-desemprego: o Departamento do Trabalho bloqueia acesso automático).
URL_FRED_API = ("https://api.stlouisfed.org/fred/series/observations?series_id={s}&api_key={k}"
                "&file_type=json&observation_start={d}")


# --- fontes oficiais (SITE-021) -------------------------------------------------------------------------
URL_BLS = "https://api.bls.gov/publicAPI/v1/timeseries/data/{s}"
BLS = {"CPIAUCNS": "CUUR0000SA0", "CPILFENS": "CUUR0000SA0L1E", "PAYEMS": "CES0000000001"}
URL_NYFED = "https://markets.newyorkfed.org/api/rates/{s}/last/{n}.json"
NYFED = {"SOFR": "secured/sofr", "EFFR": "unsecured/effr"}
URL_REPO = "https://markets.newyorkfed.org/api/rp/repo/all/results/last/40.json"
URL_TGA = ("https://api.fiscaldata.treasury.gov/services/api/fiscal_service/v1/accounting/dts/operating_cash_balance"
           "?filter=record_date:gte:{d}&sort=-record_date&page%5Bsize%5D=1000")
URL_TESOURO = ("https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rates.csv/"
               "{a}/all?type={tipo}&field_tdr_date_value={a}&page&_format=csv")
# SITE-028 (31/12/2026): produção industrial e M2 direto do Fed (o FRED não responde nem do PC nem da nuvem).
URL_FED_IP = "https://www.federalreserve.gov/releases/g17/ipdisk/ip_sa.txt"
URL_FED_H6 = "https://www.federalreserve.gov/datadownload/Output.aspx?rel=H6&filetype=zip"
OFICIAL_NOME = {"CPIAUCNS": "BLS", "CPILFENS": "BLS", "PAYEMS": "BLS", "SOFR": "Fed de NY", "EFFR": "Fed de NY",
                "RPONTTLD": "Fed de NY", "WDTGAL": "Tesouro dos EUA", "T10YIE": "Tesouro dos EUA",
                "INDPRO": "Fed", "M2SL": "Fed"}


def _epoch(d):
    return int(dt.datetime(d.year, d.month, d.day, tzinfo=dt.timezone.utc).timestamp())


def _montar(pares, ultimos=None, minimo=3):
    pares = sorted(pares)
    if len(pares) < minimo:
        raise ValueError("série curta")
    if ultimos:
        pares = pares[-ultimos:]
    return {"t": [_epoch(d) for d, _ in pares], "c": [round(v, 6) for _, v in pares]}


def bls(bruto):
    """API v1 do BLS (sem chave, últimos 3 anos) -> série mensal; o dia 1 do mês marca o mês, como no FRED."""
    j = json.loads(bruto)
    if j.get("status") != "REQUEST_SUCCEEDED":
        raise ValueError("BLS: " + str(j.get("status")))
    pares = []
    for x in j["Results"]["series"][0]["data"]:
        p = x.get("period", "")
        if not re.match(r"M(0[1-9]|1[0-2])$", p):      # M13 = média do ano
            continue
        try:
            pares.append((dt.date(int(x["year"]), int(p[1:]), 1), float(x["value"])))
        except (ValueError, KeyError):
            continue                                    # mês sem dado (ex.: "-")
    return _montar(pares, minimo=13)


def nyfed_taxa(bruto, ultimos=None):
    pares = [(dt.date.fromisoformat(x["effectiveDate"]), float(x["percentRate"]))
             for x in json.loads(bruto).get("refRates", []) if x.get("percentRate") is not None]
    return _montar(pares, ultimos)


def nyfed_repo(bruto, ultimos=None):
    """Operações de repo do Fed (inclui a Standing Repo Facility): soma do aceito no overnight, por dia, em dólares."""
    dia = {}
    for op in json.loads(bruto).get("repo", {}).get("operations", []):
        if op.get("operationType", "Repo") != "Repo" or "overnight" not in str(op.get("term", "")).lower():
            continue
        d = dt.date.fromisoformat(op["operationDate"])
        dia[d] = dia.get(d, 0.0) + float(op.get("totalAmtAccepted") or 0)
    return _montar(dia.items(), ultimos, minimo=1)


def tga(bruto):
    """Daily Treasury Statement -> saldo da conta do Tesouro na quarta-feira (como o WDTGAL do FRED), em dólares.
    O DTS dá o valor em milhões; na linha de fechamento ele vem em open_today_bal (close_today_bal fica vazio)."""
    dia = {}
    for x in json.loads(bruto).get("data", []):
        tipo = str(x.get("account_type", ""))
        if "Treasury General Account" not in tipo or "Closing Balance" not in tipo:
            continue
        for campo in ("close_today_bal", "open_today_bal"):
            try:
                dia[dt.date.fromisoformat(x["record_date"])] = float(x[campo]) * 1e6
                break
            except (TypeError, ValueError, KeyError):
                continue
    semana = {}
    for d, v in dia.items():                            # última leitura até a quarta de cada semana
        if d.weekday() <= 2:
            k = d.isocalendar()[:2]
            if k not in semana or d > semana[k][0]:
                semana[k] = (d, v)
    return _montar(semana.values(), minimo=6)


def tesouro_10a(bruto):
    """CSV de curva diária do Tesouro -> {data: taxa de 10 anos}."""
    linhas = list(csv.reader(io.StringIO(bruto.decode("utf-8-sig"))))
    cab = [c.strip().lower() for c in linhas[0]]
    i = cab.index("10 yr")
    o = {}
    for ln in linhas[1:]:
        try:
            o[dt.datetime.strptime(ln[0].strip(), "%m/%d/%Y").date()] = float(ln[i])
        except (ValueError, IndexError):
            continue
    return o


def implicita_10a(nominal, real, ultimos=None):
    """Inflação implícita de 10 anos (como o T10YIE do FRED): taxa nominal menos taxa real, dia a dia."""
    return _montar([(d, round(nominal[d] - real[d], 2)) for d in nominal if d in real], ultimos)


def fed_ip(bruto, ultimos=36):
    """G.17 do Fed (ip_sa.txt): linhas '"B50001"  ANO  jan ... dez' do índice total com ajuste sazonal -> série mensal."""
    pares = []
    for ln in bruto.decode("latin1").splitlines():
        p = ln.split()
        if len(p) < 3 or p[0].strip('"') != "B50001" or not p[1].isdigit():
            continue
        for m, v in enumerate(p[2:14], start=1):
            try:
                pares.append((dt.date(int(p[1]), m, 1), float(v)))
            except ValueError:
                continue
    return _montar(pares, ultimos, minimo=13)


def fed_m2(bruto, ultimos=36):
    """H.6 do Fed (pacote zip, H6_data.xml): série M2.M (mensal, com ajuste sazonal, em bilhões, como o M2SL do FRED)."""
    xml = zipfile.ZipFile(io.BytesIO(bruto)).read("H6_data.xml").decode("utf-8", "replace")
    m = re.search(r'<kf:Series[^>]*SERIES_NAME="M2\.M"[^>]*>(.*?)</kf:Series>', xml, re.S)
    if not m:
        raise ValueError("H.6 sem a série M2.M")
    pares = []
    for st, v, t in re.findall(r'<frb:Obs OBS_STATUS="(\w+)" OBS_VALUE="([-\d.]+)" TIME_PERIOD="(\d{4}-\d{2})', m.group(1)):
        if st == "A":
            pares.append((dt.date(int(t[:4]), int(t[5:7]), 1), float(v)))
    return _montar(pares, ultimos, minimo=13)


def oficiais(agora):
    """Busca os 10 marcadores nas fontes oficiais. Devolve (séries, falhas)."""
    out, falhas = {}, []
    def tentar(sid, f):
        try:
            out[sid] = f()
        except Exception as e:
            falhas.append(f"{OFICIAL_NOME[sid]} {sid}: {type(e).__name__}")
    for sid, b in BLS.items():
        tentar(sid, lambda b=b: bls(baixar(URL_BLS.format(s=b))))
    for sid, caminho in NYFED.items():
        tentar(sid, lambda c=caminho, sid=sid: nyfed_taxa(baixar(URL_NYFED.format(s=c, n=DIARIAS[sid])), DIARIAS[sid]))
    tentar("RPONTTLD", lambda: nyfed_repo(baixar(URL_REPO), DIARIAS["RPONTTLD"]))
    desde = (agora - dt.timedelta(days=120)).strftime("%Y-%m-%d")
    tentar("WDTGAL", lambda: tga(baixar(URL_TGA.format(d=desde))))
    def t10():
        nom, real = {}, {}
        for a in (agora.year - 1, agora.year):
            nom.update(tesouro_10a(baixar(URL_TESOURO.format(a=a, tipo="daily_treasury_yield_curve"))))
            real.update(tesouro_10a(baixar(URL_TESOURO.format(a=a, tipo="daily_treasury_real_yield_curve"))))
        return implicita_10a(nom, real, DIARIAS["T10YIE"])
    tentar("T10YIE", t10)
    tentar("INDPRO", lambda: fed_ip(baixar(URL_FED_IP)))
    tentar("M2SL", lambda: fed_m2(baixar(URL_FED_H6)))
    return out, falhas


def baixar(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=20) as r:
        return r.read()


def cotacao(bruto):
    """Resposta do Yahoo -> {last, chg (% no dia), ts, m1 (% em ~1 mês)}."""
    res = json.loads(bruto)["chart"]["result"][0]
    meta, ts = res["meta"], res.get("timestamp") or []
    closes = res["indicators"]["quote"][0]["close"]
    pts = [(t, c) for t, c in zip(ts, closes) if c is not None and math.isfinite(c)]
    last = meta.get("regularMarketPrice")
    quando = meta.get("regularMarketTime") or (pts[-1][0] if pts else None)
    if last is None or quando is None or len(pts) < 15:
        raise ValueError("cotação incompleta")
    off = meta.get("gmtoffset", 0)
    dia = lambda t: dt.datetime.utcfromtimestamp(t + off).date()
    ant = [c for t, c in pts if dia(t) < dia(quando)]
    if not ant:
        raise ValueError("sem fechamento anterior")
    mes = [c for t, c in pts if t <= quando - 30 * 86400]
    base_mes = mes[-1] if mes else pts[0][1]
    return {"last": round(last, 6), "chg": round((last / ant[-1] - 1) * 100, 4), "ts": int(quando),
            "m1": round((last / base_mes - 1) * 100, 4)}


def serie(bruto, mult=1, ultimos=None):
    """CSV do FRED -> {t: [epoch], c: [valor]}; pula dias sem dado ('.')."""
    t, c = [], []
    for linha in csv.reader(io.StringIO(bruto.decode("utf-8"))):
        if len(linha) < 2 or not re.match(r"\d{4}-\d{2}-\d{2}$", linha[0]):
            continue
        try:
            v = float(linha[1])
        except ValueError:
            continue
        d = dt.datetime.strptime(linha[0], "%Y-%m-%d").replace(tzinfo=dt.timezone.utc)
        t.append(int(d.timestamp()))
        c.append(round(v * mult, 6))
    if len(c) < 3:
        raise ValueError("série curta")
    if ultimos:
        t, c = t[-ultimos:], c[-ultimos:]
    return {"t": t, "c": c}


def serie_api(bruto, mult=1, ultimos=None):
    """JSON da API do FRED -> {t, c}; pula dias sem dado ('.')."""
    t, c = [], []
    for o in json.loads(bruto).get("observations", []):
        try:
            v = float(o["value"])
            d = dt.datetime.strptime(o["date"], "%Y-%m-%d").replace(tzinfo=dt.timezone.utc)
        except (KeyError, ValueError):
            continue
        t.append(int(d.timestamp()))
        c.append(round(v * mult, 6))
    if len(c) < 3:
        raise ValueError("série curta")
    if ultimos:
        t, c = t[-ultimos:], c[-ultimos:]
    return {"t": t, "c": c}


CHAVE_PROIBIDA = re.compile(r"(usd|dollar|dolar|balance|saldo|equity|cash|caixa|amount|valor|price|preco|"
                            r"strike|quantity|qty|contracts|notional|account)", re.I)


def conferir(d):
    erros = []
    def andar(o, cam):
        if isinstance(o, dict):
            for k, v in o.items():
                if CHAVE_PROIBIDA.search(k):
                    erros.append("campo proibido " + cam + k)
                andar(v, cam + k + ".")
        elif isinstance(o, list):
            for v in o:
                andar(v, cam)
        elif isinstance(o, str) and re.search(r"(US|R)?\$\s*\d", o):
            erros.append("texto com valor em dinheiro em " + cam)
        elif isinstance(o, float) and not math.isfinite(o):
            erros.append("número inválido em " + cam)
    andar(d, "")
    if len(d.get("quotes", {})) < 8:
        erros.append("poucas cotações")
    if len(d.get("series", {})) < 6:
        erros.append("poucos marcadores")
    return erros


def juntar(a, b):
    """Junta dois farol.json: de cada cotação e de cada marcador fica o mais recente (pela hora em que foi lido).
    Usado na nuvem (GitHub Actions), onde o FRED não responde: os marcadores vêm do arquivo que o PC publica."""
    if not b:
        return a
    a = json.loads(json.dumps(a or {}))
    for chave, quando in (("quotes", "quotes_at"), ("series", "series_at")):
        a.setdefault(chave, {}); a.setdefault(quando, {})
        for k, v in (b.get(chave) or {}).items():
            tb = (b.get(quando) or {}).get(k, "")
            if k not in a[chave] or dt.datetime.fromisoformat(tb or "1970-01-01T00:00:00+00:00") > dt.datetime.fromisoformat(a[quando].get(k) or "1970-01-01T00:00:00+00:00"):
                a[chave][k] = v
                a[quando][k] = tb
                if chave == "series" and k in (b.get("series_src") or {}):
                    a.setdefault("series_src", {})[k] = b["series_src"][k]
    return a


def gerar(anterior, agora=None, fred=True, oficial=True):
    agora = agora or dt.datetime.now(dt.timezone.utc)
    quotes = dict((anterior or {}).get("quotes", {}))
    series = dict((anterior or {}).get("series", {}))
    q_at = dict((anterior or {}).get("quotes_at", {}))
    s_at = dict((anterior or {}).get("series_at", {}))
    falhas = []
    for k, yh in YAHOO.items():
        try:
            quotes[k] = cotacao(baixar(URL_YAHOO.format(s=urllib.request.quote(yh))))
            q_at[k] = agora.isoformat(timespec="seconds")
        except Exception as e:
            falhas.append(f"{yh}: {type(e).__name__}")
    src = dict((anterior or {}).get("series_src", {}))
    feitos = set()
    if oficial:
        ofi, f2 = oficiais(agora)
        falhas += f2
        for sid, v in ofi.items():
            series[sid] = v
            s_at[sid] = agora.isoformat(timespec="seconds")
            src[sid] = OFICIAL_NOME[sid]
            feitos.add(sid)
    desde = (agora - dt.timedelta(days=3 * 366)).strftime("%Y-%m-%d")
    chave = os.environ.get("FRED_API_KEY", "").strip()
    for s, mult in (FRED.items() if (fred or chave) else []):
        if s in feitos:
            continue
        try:
            if chave:   # a chave nunca vai para o arquivo nem para o log: as falhas registram só o tipo do erro
                series[s] = serie_api(baixar(URL_FRED_API.format(s=s, k=chave, d=desde)), mult, DIARIAS.get(s))
            else:
                series[s] = serie(baixar(URL_FRED.format(s=s, d=desde)), mult, DIARIAS.get(s))
            s_at[s] = agora.isoformat(timespec="seconds")
            src[s] = "FRED"
        except Exception as e:
            falhas.append(f"FRED {s}: {type(e).__name__}")
    return {
        "scope": "Farol: dados públicos de mercado (Yahoo Finance) e marcadores dos EUA das fontes oficiais (BLS, Tesouro dos EUA, Fed de Nova York) e do FRED. A leitura risk-on/risk-off é calculada no site. Não é recomendação.",
        "generated_at": agora.astimezone(dt.timezone(dt.timedelta(hours=-3))).isoformat(timespec="seconds"),
        "quotes": quotes, "quotes_at": q_at, "series": series, "series_at": s_at, "series_src": src,
        "sources": {"quotes": "Yahoo Finance, com atraso",
                    "series": rotulo_fontes(src)},
    }, falhas


def rotulo_fontes(src):
    usadas = [n for n in ("BLS", "Tesouro dos EUA", "Fed", "Fed de NY") if n in src.values()]
    if not usadas:
        return "FRED (Fed de St. Louis)"
    return ", ".join(usadas) + " (oficiais)" + (" e FRED" if "FRED" in src.values() else "")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--saida", default=SAIDA_PADRAO)
    ap.add_argument("--sem-fred", action="store_true", help="não buscar o FRED (na nuvem ele não responde)")
    ap.add_argument("--sem-oficiais", action="store_true", help="não buscar BLS, Tesouro e Fed de NY")
    ap.add_argument("--juntar", help="outro farol.json; de cada item fica o mais recente")
    a = ap.parse_args()
    anterior = None
    if os.path.exists(a.saida):
        try:
            with open(a.saida, encoding="utf-8") as fh:
                anterior = json.load(fh)
        except Exception:
            anterior = None
    if a.juntar and os.path.exists(a.juntar):
        try:
            with open(a.juntar, encoding="utf-8") as fh:
                anterior = juntar(anterior, json.load(fh))
        except Exception:
            pass
    d, falhas = gerar(anterior, fred=not a.sem_fred, oficial=not a.sem_oficiais)
    erros = conferir(d)
    hora = dt.datetime.now().strftime("%Y-%m-%d %H:%M")
    if erros:
        linha = f"{hora}  FALHA  farol.json não gravado: {'; '.join(erros)}" + (f" · fontes: {', '.join(falhas)}" if falhas else "")
        print(linha)
        with open(LOG, "a", encoding="utf-8") as fh:
            fh.write(linha + "\n")
        return 1
    os.makedirs(os.path.dirname(a.saida), exist_ok=True)
    tmp = a.saida + ".tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(d, fh, ensure_ascii=False, separators=(",", ":"))
    os.replace(tmp, a.saida)
    linha = f"{hora}  OK  {len(d['quotes'])} cotações · {len(d['series'])} marcadores" + (f" · sem novidade: {', '.join(falhas)}" if falhas else "")
    print(linha)
    with open(LOG, "a", encoding="utf-8") as fh:
        fh.write(linha + "\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
