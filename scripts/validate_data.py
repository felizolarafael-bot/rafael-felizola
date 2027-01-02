#!/usr/bin/env python3
"""Confere todos os arquivos de data/ antes de entrar no site (repositório e site são públicos).

Uso:  python scripts/validate_data.py [pasta]      (padrão: data)
      Sem argumento, também confere m/b5197432b58d/data (Mercúrio).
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
RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MERCURIO = os.path.join(RAIZ, "m", "b5197432b58d", "data")
# No Mercúrio o JSON público também não pode ter crédito, margem em dólar, resultado em dólar nem strike.
# Nomes exatos: ret_margem_pct e realizado_pct são porcentagens e podem ficar.
CHAVE_EXATA_MERCURIO = {
    "strike", "credito", "margem", "capital", "inicial", "realizado", "em_aberto",
    "recompra", "recompra_mid", "resultado", "pl", "spot", "preco", "preco_exec",
    "premio", "bid", "ask", "mid", "theo", "pr", "pb", "pa", "cw", "pw", "flip",
    "flip2", "mp", "call_wall", "put_wall", "risco_puts", "custo", "custo_abertura",
    "expectativa", "dd_max", "sinal_abertura", "sinal_fechamento", "sinais",
    "opcao", "atual", "media", "pico", "saldo", "balance",
}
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


def andar(obj, caminho, arquivo, chave_rx=None, chaves_exatas=None):
    rx = chave_rx or CHAVE_PROIBIDA
    if isinstance(obj, dict):
        for k, v in obj.items():
            kl = str(k)
            ruim = (rx.search(kl) and kl not in CHAVE_PERMITIDA)
            if chaves_exatas and kl.lower() in chaves_exatas:
                ruim = True
            if ruim:
                erros.append(f"{arquivo}: campo proibido '{caminho}{k}'")
            andar(v, f"{caminho}{k}.", arquivo, rx, chaves_exatas)
    elif isinstance(obj, list):
        for i, v in enumerate(obj):
            andar(v, f"{caminho}{i}.", arquivo, rx, chaves_exatas)
    elif isinstance(obj, str):
        for rx, motivo in TEXTO_PROIBIDO:
            if rx.search(obj):
                erros.append(f"{arquivo}: {motivo} em '{caminho.rstrip('.')}': {obj[:80]!r}")


def validar_pasta(pasta, chave_rx=None, chaves_exatas=None):
    nomes = sorted(n for n in os.listdir(pasta) if n.endswith(".json"))
    if not nomes:
        erros.append(f"nenhum .json em {pasta}")
        return 0
    for n in nomes:
        caminho = os.path.join(pasta, n)
        try:
            with open(caminho, encoding="utf-8") as fh:
                d = json.load(fh)
        except Exception as e:
            erros.append(f"{n}: não abre como JSON ({e})")
            continue
        andar(d, "", n, chave_rx, chaves_exatas)
    return len(nomes)


def main():
    if not os.path.isdir(PASTA):
        print(f"ERRO: pasta inexistente {PASTA}")
        return 1
    n = validar_pasta(PASTA)
    if n == 0 and not erros:
        print(f"ERRO: nenhum .json em {PASTA}")
        return 1
    perf = os.path.join(PASTA, "performance.json")
    if os.path.exists(perf):
        val = os.path.join(os.path.dirname(os.path.abspath(__file__)), "validate_performance.py")
        r = subprocess.run([sys.executable, val, perf], capture_output=True, text=True, encoding="utf-8")
        if r.returncode != 0:
            erros.append("performance.json reprovado pelo validate_performance.py:\n" + (r.stdout + r.stderr).strip())
    # Conferência padrão (pasta data): também o painel Mercúrio, que é público.
    extra = 0
    pasta_abs = os.path.abspath(PASTA)
    if pasta_abs == os.path.abspath(os.path.join(RAIZ, "data")) or PASTA in ("data", "./data"):
        if os.path.isdir(MERCURIO):
            extra = validar_pasta(MERCURIO, CHAVE_PROIBIDA, CHAVE_EXATA_MERCURIO)
            san = os.path.join(RAIZ, "scripts", "sanitizar_mercurio.py")
            r = subprocess.run([sys.executable, san, "--check"], capture_output=True, text=True, encoding="utf-8")
            if r.returncode != 0:
                erros.append("Mercúrio reprovado pelo sanitizar_mercurio.py --check:\n" + (r.stdout + r.stderr).strip())
    if erros:
        print("REPROVADO — nada disto pode ir ao site:")
        for e in erros:
            print("  -", e)
        return 1
    msg = f"OK — {n} arquivos de {PASTA}/ sem dinheiro, conta ou posição."
    if extra:
        msg += f" Mercúrio: {extra} arquivos só em %."
    print(msg)
    return 0


if __name__ == "__main__":
    sys.exit(main())
