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
