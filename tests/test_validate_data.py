"""O validador barra dinheiro, conta e posição (dados fictícios, gerados aqui)."""
import json, os, subprocess, sys

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
VAL = os.path.join(RAIZ, "scripts", "validate_data.py")


def rodar(tmp_path, conteudo):
    d = tmp_path / "data"
    d.mkdir(exist_ok=True)
    (d / "x.json").write_text(json.dumps(conteudo), encoding="utf-8")
    return subprocess.run([sys.executable, VAL, str(d)], capture_output=True, text=True, encoding="utf-8")


def test_aceita_so_porcentagem(tmp_path):
    assert rodar(tmp_path, {"ytd_return_on_margin_pct": 12.3, "closed_trades": 4}).returncode == 0


def test_barra_campo_em_dolar(tmp_path):
    r = rodar(tmp_path, {"pnl_usd": 1234.5})
    assert r.returncode == 1 and "campo proibido" in r.stdout


def test_barra_saldo_e_strike(tmp_path):
    assert rodar(tmp_path, {"positions": [{"strike": 600}]}).returncode == 1
    assert rodar(tmp_path, {"net_liq": 48000}).returncode == 1


def test_barra_texto_com_valor(tmp_path):
    assert rodar(tmp_path, {"nota": "lucro de US$ 300 no dia"}).returncode == 1
    assert rodar(tmp_path, {"nota": "custou $45 de comissão"}).returncode == 1


def test_barra_numero_de_conta(tmp_path):
    assert rodar(tmp_path, {"account_label": "Conta 9AB12345"}).returncode == 1


def test_dados_publicados_passam():
    r = subprocess.run([sys.executable, VAL, os.path.join(RAIZ, "data")], capture_output=True, text=True, encoding="utf-8")
    assert r.returncode == 0, r.stdout


def test_sanitizar_mercurio_tira_dolar_e_strike():
    sys.path.insert(0, os.path.join(RAIZ, "scripts"))
    import sanitizar_mercurio as sm
    bruto = {
        "SPY": {"spot": 100.0, "lv0": [[105, "res", "GEX +", "", {"otm": 90, "pr": 1.2}]]},
        "meta": {
            "stamp": "Dados tastytrade · SPY 100,00",
            "placar": {
                "conta": {"inicial": 100000, "atual": 100430, "realizado": 430, "em_aberto": 0, "retorno_pct": 0.43, "dd_pct": -1.0,
                          "curva": [{"data": "2026-11-12", "capital": 100000}, {"data": "2026-11-13", "capital": 100430}]},
                "abertas": [{"symbol": "SPY", "spot": 100, "credito": 200, "margem": 1000, "pl": -50,
                             "pernas": [{"lado": "put", "strike": 95, "opcao": "SPY   270219P00095000"}]}],
                "metricas": {},
                "extras": {"mensal": [{"mes": "2026-11", "n": 1, "resultado": -50, "ret_pct": -0.05, "acerto_pct": 0}]},
            },
        },
    }
    limpo = sm.sanitizar_dados(bruto)
    assert sm.problemas_em(limpo) == []
    assert "spot" not in limpo["SPY"]
    assert limpo["SPY"]["lv0"][0][0] == 5.0
    assert limpo["meta"]["placar"]["conta"]["retorno_pct"] == 0.43
    assert '"credito"' not in json.dumps(limpo)
    assert '"strike"' not in json.dumps(limpo)
    assert limpo["meta"]["placar"]["abertas"][0]["ret_margem_pct"] == -5.0
