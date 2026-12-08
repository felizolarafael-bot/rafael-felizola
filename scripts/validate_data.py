#!/usr/bin/env python3
"""Confere todos os arquivos de data/ antes de entrar no site (repositório e site são públicos).

Uso:  python scripts/validate_data.py [pasta]      (padrão: data)
Saída: código 0 = OK; código 1 = reprovado.

Reprova qualquer sinal de valor em dinheiro, conta ou posição:
  - nome de campo com dólar, saldo, patrimônio, caixa, preço, strike, quantidade, conta etc.;
  - texto com "US$", "$" seguido de número ou "R$";
  - algo com cara de número de conta da corretora (ex.: 9XX99999).
Depois roda o validate_performance.py no performance.json (regras próprias dele).
Escrito pelo Claude do site em 08/12/2026 (TAREFA etapas 1-3, decisão do Rafael 08/12 08:10).
"""
import json
import os
import re
import subprocess
import sys

PASTA = sys.argv[1] if len(sys.argv) > 1 else "data"
CHAVE_PROIBIDA = re.compile(
    r"(usd|dollar|dolar|balance|saldo|net_?liq|equity|patrimonio|cash|caixa|amount|valor|pnl_abs|"
    r"price|preco|strike|position_size|quantity|qty|contracts|notional|buying_power|account_number|"
    r"conta_numero|premium_usd|credit_usd|margin_usd)", re.I)
TEXTO_PROIBIDO = [
    (re.compile(r"US\$\s*\d"), "valor em US$"),
    (re.compile(r"(?<![A-Za-z])\$\s*\d"), "valor com $"),
    (re.compile(r"R\$\s*\d"), "valor em R$"),
    (re.compile(r"\b\d[A-Z]{2}\d{5}\b"), "parece número de conta"),
]
# chaves que contêm as palavras acima mas são permitidas (explicação, não valor)
CHAVE_PERMITIDA = {"value_effect_note"}

erros = []


def andar(obj, caminho, arquivo):
    if isinstance(obj, dict):
        for k, v in obj.items():
            if CHAVE_PROIBIDA.search(str(k)) and k not in CHAVE_PERMITIDA:
                erros.append(f"{arquivo}: campo proibido '{caminho}{k}'")
            andar(v, f"{caminho}{k}.", arquivo)
    elif isinstance(obj, list):
        for i, v in enumerate(obj):
            andar(v, f"{caminho}{i}.", arquivo)
    elif isinstance(obj, str):
        for rx, motivo in TEXTO_PROIBIDO:
            if rx.search(obj):
                erros.append(f"{arquivo}: {motivo} em '{caminho.rstrip('.')}': {obj[:80]!r}")


def main():
    nomes = sorted(n for n in os.listdir(PASTA) if n.endswith(".json"))
    if not nomes:
        print(f"ERRO: nenhum .json em {PASTA}")
        return 1
    for n in nomes:
        caminho = os.path.join(PASTA, n)
        try:
            with open(caminho, encoding="utf-8") as fh:
                d = json.load(fh)
        except Exception as e:
            erros.append(f"{n}: não abre como JSON ({e})")
            continue
        andar(d, "", n)
    perf = os.path.join(PASTA, "performance.json")
    if os.path.exists(perf):
        val = os.path.join(os.path.dirname(os.path.abspath(__file__)), "validate_performance.py")
        r = subprocess.run([sys.executable, val, perf], capture_output=True, text=True, encoding="utf-8")
        if r.returncode != 0:
            erros.append("performance.json reprovado pelo validate_performance.py:\n" + (r.stdout + r.stderr).strip())
    if erros:
        print("REPROVADO — nada disto pode ir ao site:")
        for e in erros:
            print("  -", e)
        return 1
    print(f"OK — {len(nomes)} arquivos de {PASTA}/ sem dinheiro, conta ou posição.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
