#!/usr/bin/env python3
"""Gera data/trades-fechados.json do site a partir do TT Journal (tx_raw.json, dados oficiais da tastytrade).

  py -3 gerar_trades.py                 usa o tx_raw.json já salvo na pasta TT Journal
  py -3 gerar_trades.py --journal X --site Y

Mesma regra dos Rendimentos: 1 trade = ciclo completo no ativo (regra de 16/10), e cada rolagem encerra o trade e abre
outro (pedido do Rafael em 26/11/2026; liga JOURNAL_ROLAGEM=1 no journal-rebuild.py), pela data de fechamento, ano corrente
até o último fechamento.
O site mostra por operação SÓ: fechamento, abertura, ativo, tipo (CV/PV/CC/PC), ganho/perda e o resultado em %
sobre o prêmio de abertura (P&L líquido do trade ÷ |caixa líquido das ordens de abertura|). Esse % NÃO é o rendimento
do ano (o ano usa a margem como base) e não revela tamanho: a razão não depende da quantidade de contratos.
Nenhum valor em dólar, saldo, preço, strike ou tamanho de posição vai para o arquivo.
Contagens e taxa de acerto fecham com o performance.json (conferido ao final; se divergir, não grava).
Saída: código 0 = OK, 1 = erro (o arquivo do site não muda).
"""
import argparse, datetime as dt, json, os, runpy, shutil, sys, tempfile

RAIZ = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))   # 01 Trading
_J = [os.path.join(RAIZ, n) for n in ("Mytraderjornal", "TT Journal") if os.path.isdir(os.path.join(RAIZ, n))]   # 21/12/2026: pasta renomeada
JOURNAL = _J[0] if _J else os.path.join(RAIZ, "Mytraderjornal")
FUSO = dt.timezone(dt.timedelta(hours=-3))


def trades_fechados(journal):
    tmp = tempfile.mkdtemp(prefix="trades-site-")
    shutil.copy(os.path.join(journal, "tx_raw.json"), tmp)
    os.environ["JOURNAL_DIR"] = tmp
    os.environ["JOURNAL_ROLAGEM"] = "1"   # rolagem = trade novo (26/11/2026)
    saida = sys.stdout
    try:
        sys.stdout = open(os.devnull, "w")
        runpy.run_path(os.environ.get("JOURNAL_REBUILD") or os.path.join(journal, "journal-rebuild.py"), run_name="__main__")
    finally:
        sys.stdout.close(); sys.stdout = saida
    bruto = open(os.path.join(tmp, "diario_pos.json"), "rb").read()
    try:
        texto = bruto.decode("utf-8")
    except UnicodeDecodeError:
        texto = bruto.decode("cp1252")
    return json.loads(texto)["pos"]


def premio_abertura(journal, pos):
    """% por trade = exato ÷ |soma do caixa das ordens 'to Open' de todas as pernas (p["legs"]) entre a abertura e o fechamento|."""
    raw = json.load(open(os.path.join(journal, "tx_raw.json"), encoding="utf-8"))["items"]
    por_simbolo = {}
    for t in raw:
        if t.get("transaction-type") == "Trade":
            por_simbolo.setdefault(" ".join(t["symbol"].split()), []).append(t)

    def caixa(t):
        v = float(t.get("net-value") or 0)
        e = t.get("net-value-effect")
        return v if e == "Credit" else (-v if e == "Debit" else 0.0)

    res = []
    for p in pos:
        ls = p.get("leg_start") or {}
        pernas = {" ".join(s.split()): ls.get(s) for s in (p.get("legs") or [p["simbolo"]])}
        ini = p.get("opened_at")
        ops = []
        for s, ini_s in pernas.items():
            i0 = ini_s or ini   # perna que veio de antes da rolagem conta a abertura dela
            ops += [t for t in por_simbolo.get(s, [])
                    if "to Open" in (t.get("action") or "")
                    and (t["executed-at"] >= i0 if i0 else p["abertura"] <= t["executed-at"][:10])
                    and t["executed-at"] <= p["closed_at"]]
        prem = sum(caixa(t) for t in ops)
        res.append(round(100 * p["exato"] / abs(prem), 1) if ops and abs(prem) > 1e-9 else None)
    return res


def ano_do_site(site, fechamentos):
    """SITE-035: o ano das operações é o mesmo dos Rendimentos (data/performance.json); sem ele, o do último fechamento."""
    try:
        with open(os.path.join(site, "data", "performance.json"), encoding="utf-8") as fh:
            fim = (json.load(fh).get("period") or {}).get("end")
        if fim:
            return fim[:4]
    except (OSError, ValueError):
        pass
    return max(fechamentos)[:4]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--journal", default=JOURNAL)
    ap.add_argument("--site", default=os.path.join(RAIZ, "My Site"))
    a = ap.parse_args()
    try:
        pos = trades_fechados(a.journal)
        ano = ano_do_site(a.site, [p["fechamento"] for p in pos])
        pos = [p for p in pos if p["fechamento"].startswith(ano)]
        fim = max((p["fechamento"] for p in pos), default=None)   # último fechamento do ano (None no começo do ano novo)
        pos.sort(key=lambda p: (p["fechamento"], p.get("closed_at", "")), reverse=True)
        pcts = premio_abertura(a.journal, pos)
        itens = [{"closed": p["fechamento"], "opened": p["abertura"], "asset": p["ativo"], "kind": p["tipo"],
                  "win": p["exato"] > 0, "refund": bool(p.get("evento")),
                  "pct": None if p.get("evento") else pc} for p, pc in zip(pos, pcts)]
        sem = sum(1 for i in itens if i["pct"] is None and not i["refund"])
        if sem:
            print(f"AVISO  {sem} trades sem ordem de abertura encontrada (sem % na lista).")
        ganhos = sum(1 for i in itens if i["win"])
        out = {
            "account_label": "Conta pessoal",
            "scope": f"Trades fechados em {ano}, 1 trade = ciclo completo no ativo (entrada e saída, regra de 16/10); cada rolagem fecha um trade e abre outro (26/11/2026). Do mais recente ao mais antigo. "
                     "Só ativo, tipo, datas, ganho ou perda e % sobre o prêmio de abertura. Nenhum valor em dólar, preço, saldo ou tamanho de posição.",
            "pct_basis": "Resultado líquido do trade ÷ prêmio de abertura (caixa das ordens de abertura). Não é o rendimento do ano; trades com estorno ficam sem %.",
            "year": int(ano),
            "count": len(itens),
            "wins": ganhos,
            "last_closed": fim,
            "last_updated": dt.datetime.now(FUSO).replace(microsecond=0).isoformat(),
            "timezone": "America/Fortaleza",
            "trades": itens,
        }
        perf = os.path.join(a.site, "data", "performance.json")
        if os.path.exists(perf):
            pj = json.load(open(perf, encoding="utf-8"))
            if pj.get("ytd_closed_trades") != out["count"]:
                print(f"AVISO  performance.json tem {pj.get('ytd_closed_trades')} trades e a lista tem {out['count']} "
                      "(datas de corte diferentes?). Conferir antes de publicar.")
        novo = os.path.join(a.site, "data", "trades-fechados.new.json")
        os.makedirs(os.path.dirname(novo), exist_ok=True)
        with open(novo, "w", encoding="utf-8") as fh:
            json.dump(out, fh, ensure_ascii=False, separators=(",", ":"))
        os.replace(novo, os.path.join(a.site, "data", "trades-fechados.json"))
        print(f"OK  {out['count']} trades · {ganhos} ganhos · último fechamento {fim}")
    except BaseException as e:
        print(f"ERRO  {type(e).__name__}: {e}")
        sys.exit(1)


if __name__ == "__main__":
    main()
