#!/usr/bin/env python3
"""SITE-034: avisa quando os dados de Rendimentos do site param de atualizar.

  python scripts/vigia_dados.py <performance.json do PC (main)> [<performance.json da nuvem (site-dados)>]

Mesma régua do selo do site (assets/js/selo.js): conta os dias úteis depois da data dos dados até hoje
(Fortaleza), pulando sábado, domingo e os dias de bolsa fechada de data/agenda-eua.json. Mais de 2 = parado.
Só avisa se AS DUAS fontes estiverem paradas: se o PC falhar e a nuvem estiver em dia, o site ainda tem dado novo.
Código de saída 1 = parado: o GitHub Actions marca a rodada como falha e manda e-mail ao dono do repositório.
"""
import datetime as dt, json, os, sys

LIMITE = 2
FUSO = dt.timezone(dt.timedelta(hours=-3))


def dias_uteis(desde, ate, fechados=()):
    """Dias úteis depois de `desde` até `ate` (inclusive), datas AAAA-MM-DD."""
    d, fim, n = dt.date.fromisoformat(desde), dt.date.fromisoformat(ate), 0
    while d < fim:
        d += dt.timedelta(days=1)
        if d.weekday() < 5 and d.isoformat() not in fechados:
            n += 1
    return n


def parado(datas, hoje, fechados=()):
    """True se nenhuma das datas está em dia (todas com mais de LIMITE dias úteis de atraso), ou se não há data."""
    datas = [x for x in datas if x]
    if not datas:
        return True
    return dias_uteis(max(datas), hoje, fechados) > LIMITE


def fechados_da_agenda(caminho):
    try:
        with open(caminho, encoding="utf-8") as fh:
            ev = json.load(fh).get("events", [])
        return {str(e.get("t", ""))[:10] for e in ev if e.get("k") == "closed"}
    except (OSError, ValueError):
        return set()


def data_dos_dados(caminho):
    try:
        with open(caminho, encoding="utf-8") as fh:
            return (json.load(fh).get("period") or {}).get("end")
    except (OSError, ValueError):
        return None


def main(argv):
    if len(argv) < 2:
        print(__doc__)
        return 0
    raiz = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    fechados = fechados_da_agenda(os.path.join(raiz, "data", "agenda-eua.json"))
    hoje = dt.datetime.now(FUSO).date().isoformat()
    nomes = ["PC", "nuvem"]
    datas = []
    for nome, cam in zip(nomes, argv[1:3]):
        d = data_dos_dados(cam)
        datas.append(d)
        print(f"{nome}: dados até {d or 'sem arquivo'}" + (f" ({dias_uteis(d, hoje, fechados)} dia(s) útil(eis) de atraso)" if d else ""))
    if parado(datas, hoje, fechados):
        print(f"PARADO: os Rendimentos do site estão há mais de {LIMITE} dias úteis sem atualizar (hoje {hoje}).")
        print("Verifique a rotina do PC (TT Rendimentos Site Manha) e a rotina da nuvem (Actions > Dados do site).")
        return 1
    print("OK: dados em dia.")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
