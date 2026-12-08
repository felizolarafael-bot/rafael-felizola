"""Regra da rolagem com transações fictícias: uma ordem que fecha e abre pernas do mesmo ativo encerra o trade."""
import json, os, subprocess, sys

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REBUILD = os.path.join(RAIZ, "tools", "journal-rebuild.py")


def tx(i, oid, quando, acao, simbolo, valor, efeito):
    return {"id": i, "order-id": oid, "executed-at": quando, "transaction-type": "Trade", "transaction-sub-type": acao,
            "action": acao, "symbol": simbolo, "underlying-symbol": "XYZ", "instrument-type": "Equity Option",
            "quantity": "1", "net-value": str(valor), "net-value-effect": efeito}


A, B = "XYZ   260220C00050000", "XYZ   260320C00055000"
TXS = [
    tx(1, 101, "2026-01-02T15:00:00Z", "Sell to Open", A, 100, "Credit"),
    # na corretora a perna nova costuma vir antes (id menor) da que fecha, na mesma ordem
    tx(2, 102, "2026-01-10T15:00:00Z", "Sell to Open", B, 200, "Credit"),
    tx(3, 102, "2026-01-10T15:00:00Z", "Buy to Close", A, 150, "Debit"),
    tx(4, 103, "2026-01-20T15:00:00Z", "Buy to Close", B, 50, "Debit"),
]


def rodar(tmp_path, rolagem):
    (tmp_path / "tx_raw.json").write_text(json.dumps({"items": TXS}), encoding="utf-8")
    env = dict(os.environ, JOURNAL_DIR=str(tmp_path), PYTHONIOENCODING="utf-8")
    env.pop("JOURNAL_ROLAGEM", None)
    if rolagem:
        env["JOURNAL_ROLAGEM"] = "1"
    subprocess.run([sys.executable, REBUILD], env=env, check=True, capture_output=True)
    return json.load(open(tmp_path / "diario_pos.json", encoding="utf-8"))["pos"]


def test_com_rolagem_viram_dois_trades(tmp_path):
    pos = rodar(tmp_path, True)
    assert [round(p["exato"], 2) for p in pos] == [-50.0, 150.0]
    assert pos[0]["rolagem"] is True and pos[0]["fechamento"] == "2026-01-10"


def test_sem_rolagem_e_um_trade_so(tmp_path):
    pos = rodar(tmp_path, False)
    assert [round(p["exato"], 2) for p in pos] == [100.0]
