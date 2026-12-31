#!/usr/bin/env python3
"""SITE-033: compara os dados do site gerados na nuvem com os publicados pelo PC, ignorando o horário da geração.

  python scripts/comparar_dados.py <pasta data do PC> <pasta data da nuvem>

Mostra só IGUAL ou DIFERENTE e o NOME das chaves que mudaram, nunca os valores (o registro do GitHub Actions é
público). Sempre sai com código 0: a comparação informa, não bloqueia. Enquanto a nuvem roda em paralelo, o site
continua lendo os dados do PC.
"""
import json, os, sys

ARQUIVOS = ["performance", "trades-fechados", "benchmark"]
IGNORA = {"last_updated", "generated_at", "updated_at"}


def _limpa(o):
    if isinstance(o, dict):
        return {k: _limpa(v) for k, v in o.items() if k not in IGNORA}
    if isinstance(o, list):
        return [_limpa(x) for x in o]
    return o


def _abre(caminho):
    try:
        with open(caminho, encoding="utf-8") as fh:
            return _limpa(json.load(fh))
    except (OSError, ValueError):
        return None


def comparar(pasta_pc, pasta_nuvem, arquivos=ARQUIVOS):
    """Lista de (arquivo, igual, chaves de primeiro nível que diferem)."""
    out = []
    for nome in arquivos:
        a = _abre(os.path.join(pasta_pc, nome + ".json"))
        b = _abre(os.path.join(pasta_nuvem, nome + ".json"))
        if a is None or b is None:
            out.append((nome, False, ["arquivo ausente ou ilegível"]))
            continue
        if isinstance(a, dict) and isinstance(b, dict):
            chaves = sorted(k for k in set(a) | set(b) if a.get(k) != b.get(k))
        else:
            chaves = [] if a == b else ["conteúdo"]
        out.append((nome, not chaves, chaves))
    return out


def main(argv):
    if len(argv) != 3:
        print(__doc__)
        return 0
    for nome, igual, chaves in comparar(argv[1], argv[2]):
        print(f"{nome}: " + ("IGUAL ao PC" if igual else "DIFERENTE do PC nas chaves: " + ", ".join(chaves)))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
