#!/usr/bin/env python3
"""Gera data/farol.json para a seção Farol do site (pedido do Rafael 23/12/2026: trocar o Calendário pelo Farol).

O Farol no Claude busca os dados no TradingView, que o visitante do site não tem. Aqui os mesmos números vêm de
fontes públicas e o site faz a conta no navegador (assets/js/farol.js), igual à página do Claude:
  - cotações do dia e do mês: Yahoo Finance (gráfico diário);
  - marcadores de inflação, crescimento e liquidez: FRED (Fed de St. Louis), arquivo CSV público.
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
    return a


def gerar(anterior, agora=None, fred=True):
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
    desde = (agora - dt.timedelta(days=3 * 366)).strftime("%Y-%m-%d")
    for s, mult in (FRED.items() if fred else []):
        try:
            series[s] = serie(baixar(URL_FRED.format(s=s, d=desde)), mult, DIARIAS.get(s))
            s_at[s] = agora.isoformat(timespec="seconds")
        except Exception as e:
            falhas.append(f"FRED {s}: {type(e).__name__}")
    return {
        "scope": "Farol: dados públicos de mercado (Yahoo Finance) e marcadores dos EUA (FRED). A leitura risk-on/risk-off é calculada no site. Não é recomendação.",
        "generated_at": agora.astimezone(dt.timezone(dt.timedelta(hours=-3))).isoformat(timespec="seconds"),
        "quotes": quotes, "quotes_at": q_at, "series": series, "series_at": s_at,
        "sources": {"quotes": "Yahoo Finance, com atraso",
                    "series": "FRED (Fed de St. Louis)"},
    }, falhas


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--saida", default=SAIDA_PADRAO)
    ap.add_argument("--sem-fred", action="store_true", help="não buscar o FRED (na nuvem ele não responde)")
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
    d, falhas = gerar(anterior, fred=not a.sem_fred)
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
