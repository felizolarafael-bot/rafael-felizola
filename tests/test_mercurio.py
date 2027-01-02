"""Painel Mercúrio público: só porcentagens, sem dólar, saldo, crédito, margem nem strike."""
import json
import os
import subprocess
import sys

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SAN = os.path.join(RAIZ, "scripts", "sanitizar_mercurio.py")
VAL = os.path.join(RAIZ, "scripts", "validate_data.py")
HTML = os.path.join(RAIZ, "m", "b5197432b58d", "index.html")
ATUAL = os.path.join(RAIZ, "m", "b5197432b58d", "data", "atual.json")


def test_json_publicado_passa_no_check():
    r = subprocess.run([sys.executable, SAN, "--check"], capture_output=True, text=True, encoding="utf-8")
    assert r.returncode == 0, r.stdout + r.stderr


def test_validate_data_inclui_mercurio():
    r = subprocess.run([sys.executable, VAL, os.path.join(RAIZ, "data")], capture_output=True, text=True, encoding="utf-8")
    assert r.returncode == 0, r.stdout
    assert "Mercúrio" in r.stdout


def test_atual_sem_campos_de_dinheiro():
    d = json.load(open(ATUAL, encoding="utf-8"))
    bruto = json.dumps(d)
    for chave in ("strike", "credito", "margem", "spot", "capital", "saldo"):
        assert f'"{chave}"' not in bruto
    assert "$" not in bruto
    assert d["meta"]["placar"]["conta"]["retorno_pct"] is not None
    assert "ret_pct" in d["meta"]["placar"]["extras"]["mensal"][0]


def test_html_cabeca_e_sem_dolar():
    html = open(HTML, encoding="utf-8").read()
    cabeca = html[:3500]
    assert 'lang="pt-BR"' in cabeca
    assert "noindex" in cabeca
    assert 'name="description"' in cabeca
    assert "favicon" in cabeca
    assert "US$" not in html
    assert "Crédito estimado" not in html
    assert "US$ " not in html
    assert "(Strike $751)" not in html
