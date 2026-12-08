"""Calendário de resultados: a soma dos dias de cada mês dá o mês (data/performance.json publicado, só %)."""
import json, os
from collections import defaultdict

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def test_soma_dos_dias_bate_com_o_mes():
    d = json.load(open(os.path.join(RAIZ, "data", "performance.json"), encoding="utf-8"))
    if not d.get("daily"):
        return  # calendário ainda sem dados: nada a conferir
    soma, trades = defaultdict(float), defaultdict(int)
    for x in d["daily"]:
        soma[x["date"][:7]] += x["return_on_margin_pct"]
        trades[x["date"][:7]] += x["closed_trades"]
    for m in d["monthly"]:
        k = m["month"]
        if m["closed_trades"] == 0 and k not in soma:
            continue
        assert abs(soma[k] - m["return_on_margin_pct"]) <= 0.02 + 0.005 * max(1, trades[k] // 10), (k, soma[k], m)
        assert trades[k] == m["closed_trades"], (k, trades[k], m["closed_trades"])
