#!/usr/bin/env python3
"""Sanitiza o painel Mercúrio para o repositório público (só porcentagens).

O PC do Rafael grava m/b5197432b58d/ (index.html + data/atual.json) via publicar_gex.ps1.
Este script deve rodar em seguida, antes do commit: tira saldo, P&L em dólar, crédito,
margem em dólar, strikes e preços; deixa retornos em %. Também recoloca lang, descrição,
noindex e favicon no HTML (o gerador do PC sobrescreve a página inteira).

Uso:
  python scripts/sanitizar_mercurio.py              # sanitiza os arquivos no lugar
  python scripts/sanitizar_mercurio.py --check      # só confere; código 1 se ainda houver dado proibido
"""
from __future__ import annotations

import argparse
import json
import math
import os
import re
import sys

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PAINEL = os.path.join(RAIZ, "m", "b5197432b58d")
ATUAL = os.path.join(PAINEL, "data", "atual.json")
META = os.path.join(PAINEL, "data", "meta.json")
HTML = os.path.join(PAINEL, "index.html")

# Campos em dólar, preço, strike ou posição — não podem ir ao JSON público.
CHAVES_PROIBIDAS = {
    "strike", "credito", "margem", "capital", "inicial", "realizado", "em_aberto",
    "recompra", "recompra_mid", "resultado", "pl", "spot", "preco", "preco_exec",
    "premio", "bid", "ask", "mid", "theo", "pr", "pb", "pa", "cw", "pw", "flip",
    "flip2", "flipTxt", "mp", "call_wall", "put_wall", "risco_puts", "custo",
    "custo_abertura", "expectativa", "dd_max", "sinal_abertura", "sinal_fechamento",
    "sinais", "sinais_num", "opcao", "tv", "net", "gex_bi", "gex_txt",
    "atual", "media", "pico",
}

TEXTO_DOLAR = re.compile(r"(US\$|USD|(?<![A-Za-z])\$)\s*\d", re.I)
OCC = re.compile(r"\b[A-Z]{1,6}\s*\d{6}[CP]\d{8}\b")
PRECO_NO_TEXTO = re.compile(
    r"(?<![\d/])(\d{1,5}(?:[.,]\d{1,4})?)(?![\d%])"
)

HEAD_TAGS = """<html lang="pt-BR"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="description" content="Painel Mercúrio (GEX) de Rafael Felizola. Uso interno no Discord. Resultados só em porcentagem. Não é recomendação de investimento.">
<meta name="robots" content="noindex, nofollow">
<title>Mercúrio · GEX</title>
<link rel="icon" href="../../assets/img/favicon.ico" sizes="any">
<link rel="icon" type="image/png" sizes="32x32" href="../../assets/img/favicon-32.png">
<link rel="apple-touch-icon" href="../../assets/img/apple-touch-icon.png">
"""


def _num(v):
    try:
        if v is None or isinstance(v, bool):
            return None
        return float(v)
    except (TypeError, ValueError):
        return None


def _pct(parte, todo, casas=2):
    a, b = _num(parte), _num(todo)
    if a is None or b is None or b == 0:
        return None
    return round(a / b * 100.0, casas)


def _dist(preco, spot, casas=2):
    p, s = _num(preco), _num(spot)
    if p is None or s is None or s == 0:
        return None
    return round((p - s) / s * 100.0, casas)


def _fmt_pct(p):
    if p is None:
        return "—"
    sinal = "+" if p > 0 else "−" if p < 0 else ""
    return f"{sinal}{abs(p):.2f}".replace(".", ",") + "%"


def _perto(n, spot):
    s = _num(spot)
    if s is None or s <= 0:
        return False
    return abs(n - s) / s <= 0.55 and n >= 1


def sanitizar_texto(txt, spot=None):
    if not isinstance(txt, str) or not txt:
        return txt
    s = txt
    s = s.replace("US$", "").replace("USD", "")
    s = re.sub(r"(?<![A-Za-z])\$\s*", "", s)
    s = OCC.sub("[opção]", s)
    s = re.sub(r"\(Strike\s*[^)]*\)", "", s, flags=re.I)
    s = re.sub(r"\bStrikes?\s*[:=]?\s*\$?\s*\d[\d.,]*", "nível omitido", s, flags=re.I)
    s = re.sub(r"\bstrikes\b", "níveis", s, flags=re.I)
    s = re.sub(r"\bstrike\b", "nível", s, flags=re.I)
    s = re.sub(r"\bcrédito\b", "prêmio", s, flags=re.I)
    s = re.sub(r"abaixo do THEO \([^)]*\)", "abaixo do THEO", s)

    def troca(m, texto):
        bruto = m.group(1)
        n = _num(bruto.replace(".", "").replace(",", ".")) if bruto.count(",") == 1 and bruto.count(".") > 1 else _num(bruto.replace(",", "."))
        if n is None:
            n = _num(bruto.replace(".", "").replace(",", "."))
        if n is None or spot is None or not _perto(n, spot):
            return m.group(0)
        if 1900 <= n <= 2100 and n == int(n):
            return m.group(0)
        depois = texto[m.end():m.end()+3]
        antes = texto[max(0, m.start()-2):m.start()]
        if "Δ" in depois or depois.startswith("d") or "Δ" in antes:
            return m.group(0)
        return _fmt_pct(_dist(n, spot))

    if spot:
        s = PRECO_NO_TEXTO.sub(lambda m: troca(m, s), s)
    s = re.sub(r"\s{2,}", " ", s).strip()
    return s


def _san_payload(P, spot):
    if not isinstance(P, dict):
        return P
    out = {}
    for k, v in P.items():
        if k in CHAVES_PROIBIDAS or k in {"vf", "vc", "vp", "sb", "hv"}:
            continue
        if isinstance(v, str):
            out[k] = sanitizar_texto(v, spot)
        elif isinstance(v, dict):
            out[k] = _san_payload(v, spot)
        else:
            out[k] = v
    return out


def _san_niveis(niveis, spot):
    saida = []
    for item in niveis or []:
        if not isinstance(item, list) or not item:
            continue
        dist = _dist(item[0], spot)
        novo = [dist if dist is not None else 0]
        for x in item[1:]:
            if isinstance(x, str):
                novo.append(sanitizar_texto(x, spot))
            elif isinstance(x, dict):
                novo.append(_san_payload(x, spot))
            else:
                novo.append(x)
        saida.append(novo)
    return saida


def _san_atr(A, spot):
    if not isinstance(A, dict):
        return A
    out = dict(A)
    for k in ("lo", "hi", "teto", "piso", "pc", "centro", "h", "l", "atr"):
        if k in out and _num(out[k]) is not None and k != "atr":
            d = _dist(out[k], spot)
            if d is not None:
                out[k + "_pct"] = d
            out.pop(k, None)
        elif k == "atr":
            # ATR em pontos de preço → % do spot
            p = _pct(out[k], spot)
            if p is not None:
                out["atr_pct"] = p
            out.pop("atr", None)
    if "tr" in out:
        p = _pct(out["tr"], spot)
        if p is not None:
            out["tr_pct"] = p
        out.pop("tr", None)
    for k in ("hi_ref", "lo_ref"):
        if k in out:
            d = _dist(out[k], spot)
            if d is not None:
                out[k + "_pct"] = d
            out.pop(k, None)
    return out


def _san_venda_lado(itens, spot):
    saida = []
    for x in itens or []:
        if not isinstance(x, dict):
            continue
        n = {
            "faixa": x.get("faixa"),
            "otm": x.get("otm"),
            "pop": x.get("pop"),
            "p50": x.get("p50"),
            "spread_pct": x.get("spread_pct"),
            "dist_pct": x.get("dist_pct") if x.get("dist_pct") is not None else _dist(x.get("strike"), spot),
            "parede": x.get("parede"),
            "lado": x.get("lado"),
        }
        saida.append({k: v for k, v in n.items() if v is not None})
    return saida


def _san_venda(v, spot):
    if not isinstance(v, dict):
        return v
    out = {"exp": v.get("exp"), "dte": v.get("dte")}
    if v.get("call_wall") is not None:
        out["call_wall_pct"] = _dist(v.get("call_wall"), spot)
    if v.get("put_wall") is not None:
        out["put_wall_pct"] = _dist(v.get("put_wall"), spot)
    if "call" in v:
        out["call"] = _san_venda_lado(v.get("call"), spot)
    if "put" in v:
        out["put"] = _san_venda_lado(v.get("put"), spot)
    if isinstance(v.get("davi"), dict):
        d = v["davi"]
        nd = {k: d[k] for k in ("exp", "exp_iso", "dte", "exp_type", "semanal", "indisponivel") if k in d}
        for lado in ("put", "strangle_put", "strangle_call"):
            if isinstance(d.get(lado), dict):
                nd[lado] = _san_perna_davi(d[lado], spot)
        if isinstance(d.get("perto"), dict):
            np = {}
            for pk, pv in d["perto"].items():
                if isinstance(pv, list):
                    np[pk] = [_san_perna_davi(x, spot) if isinstance(x, dict) else x for x in pv]
                elif isinstance(pv, dict):
                    np[pk] = _san_perna_davi(pv, spot)
                else:
                    np[pk] = pv
            nd["perto"] = np
        out["davi"] = nd
    return out


def _san_perna_davi(p, spot):
    return {
        "lado": p.get("lado"),
        "delta": p.get("delta"),
        "abs_delta": p.get("abs_delta"),
        "otm": p.get("otm"),
        "spread_pct": p.get("spread_pct"),
        "dist_pct": p.get("dist_pct") if p.get("dist_pct") is not None else _dist(p.get("strike"), spot),
        "pop": p.get("pop"),
        "p50": p.get("p50"),
        "acima_theo": p.get("acima_theo"),
        "acima_theo_mid": p.get("acima_theo_mid"),
    }


def _san_cards(cards, spot):
    saida = []
    for c in cards or []:
        if not isinstance(c, dict):
            continue
        n = {
            "t": c.get("t"),
            "exp": c.get("exp"),
            "regime": c.get("regime"),
            "mpl": sanitizar_texto(c.get("mpl") or "", spot) if c.get("mpl") else c.get("mpl"),
        }
        if c.get("cw") is not None:
            n["cw_pct"] = _dist(c.get("cw"), spot)
        if c.get("pw") is not None:
            n["pw_pct"] = _dist(c.get("pw"), spot)
        if c.get("flip") is not None:
            n["flip_pct"] = _dist(c.get("flip"), spot)
        if c.get("flip2") is not None:
            n["flip2_pct"] = _dist(c.get("flip2"), spot)
        if c.get("mp") is not None:
            n["mp_pct"] = _dist(c.get("mp"), spot)
        stats = []
        for row in c.get("stats") or []:
            if isinstance(row, (list, tuple)) and len(row) >= 2:
                stats.append([sanitizar_texto(str(row[0]), spot), sanitizar_texto(str(row[1]), spot)])
        if stats:
            n["stats"] = stats
        if isinstance(c.get("em"), list) and len(c["em"]) == 2:
            n["em_pct"] = [_dist(c["em"][0], spot), _dist(c["em"][1], spot)]
        saida.append(n)
    return saida


def _san_ticker(d):
    if not isinstance(d, dict):
        return d
    spot = d.get("spot")
    out = {}
    for k, v in d.items():
        if k == "spot":
            continue
        if k in ("lv0", "lv45"):
            out[k] = _san_niveis(v, spot)
        elif k in ("regime", "regime45") and isinstance(v, dict):
            out[k] = {kk: sanitizar_texto(vv, spot) if isinstance(vv, str) else vv for kk, vv in v.items()}
        elif k in ("scen", "scen45") and isinstance(v, list):
            out[k] = [
                {kk: sanitizar_texto(vv, spot) if isinstance(vv, str) else vv for kk, vv in item.items()}
                if isinstance(item, dict) else item
                for item in v
            ]
        elif k in ("tiles", "tiles45") and isinstance(v, list):
            tiles = []
            for t in v:
                if isinstance(t, dict):
                    tiles.append({kk: sanitizar_texto(vv, spot) if isinstance(vv, str) else vv for kk, vv in t.items()})
                else:
                    tiles.append(t)
            out[k] = tiles
        elif k in ("atr0", "atrw"):
            out[k] = _san_atr(v, spot)
        elif k in ("venda0", "venda45", "venda45_davi"):
            out[k] = _san_venda(v, spot)
        elif k == "cards":
            out[k] = _san_cards(v, spot)
        elif k == "semana" and isinstance(v, list):
            sem = []
            for s in v:
                if not isinstance(s, dict):
                    continue
                ns = {kk: sanitizar_texto(vv, spot) if isinstance(vv, str) else vv for kk, vv in s.items() if kk != "flip"}
                if s.get("flip") is not None:
                    if isinstance(s["flip"], str):
                        ns["flip_txt"] = sanitizar_texto(s["flip"], spot)
                    else:
                        ns["flip_pct"] = _dist(s["flip"], spot)
                sem.append(ns)
            out[k] = sem
        elif k == "vol" and isinstance(v, dict):
            out[k] = _san_vol(v, spot)
        elif k in ("sinal0", "sinal45") and isinstance(v, dict):
            ns = dict(v)
            cen = []
            for c in v.get("cen") or []:
                if isinstance(c, dict):
                    nc = {kk: vv for kk, vv in c.items() if kk not in ("flip", "total")}
                    if c.get("flip") is not None:
                        nc["flip_pct"] = _dist(c.get("flip"), spot)
                    cen.append(nc)
            ns["cen"] = cen
            if isinstance(ns.get("nivel"), str):
                ns["nivel"] = sanitizar_texto(ns["nivel"], spot)
            out[k] = ns
        elif isinstance(v, str):
            out[k] = sanitizar_texto(v, spot)
        elif isinstance(v, dict):
            out[k] = _andar_generico(v, spot)
        elif isinstance(v, list):
            out[k] = _andar_generico(v, spot)
        else:
            out[k] = v
    out["sanitizado"] = True
    return out


def _san_vol(v, spot):
    out = {}
    for k, val in v.items():
        if k in CHAVES_PROIBIDAS or k in {"conta_nlv_bpr", "gregas_carteira"}:
            continue
        if k in ("sk0", "sk30") and isinstance(val, dict):
            ns = dict(val)
            for pk in ("kp", "kc"):
                if pk in ns:
                    ns[pk + "_pct"] = _dist(ns[pk], spot)
                    ns.pop(pk, None)
            out[k] = ns
        elif isinstance(val, str):
            out[k] = sanitizar_texto(val, spot)
        elif isinstance(val, dict):
            out[k] = _andar_generico(val, spot)
        else:
            out[k] = val
    return out


def _andar_generico(obj, spot):
    if isinstance(obj, dict):
        n = {}
        for k, v in obj.items():
            if k in CHAVES_PROIBIDAS:
                continue
            n[k] = _andar_generico(v, spot)
        return n
    if isinstance(obj, list):
        return [_andar_generico(v, spot) for v in obj]
    if isinstance(obj, str):
        return sanitizar_texto(obj, spot)
    return obj


def _san_perna_placar(p, spot):
    if not isinstance(p, dict):
        return p
    return {
        "lado": p.get("lado"),
        "otm": p.get("otm"),
        "dist_pct": _dist(p.get("strike"), spot) if p.get("strike") is not None else p.get("dist_pct"),
    }


def _san_trade(a, spots):
    if not isinstance(a, dict):
        return a
    spot = _num(a.get("spot")) or spots.get(a.get("symbol"))
    n = {
        "tipo": a.get("tipo"),
        "symbol": a.get("symbol"),
        "aberta_em": a.get("aberta_em"),
        "regime": a.get("regime"),
        "origem": a.get("origem"),
        "titulo": sanitizar_texto(a.get("titulo") or "", spot) if a.get("titulo") else a.get("titulo"),
        "estrutura": a.get("estrutura"),
        "venc": a.get("venc"),
        "pop": a.get("pop"),
        "spread_pct": a.get("spread_pct"),
        "ivr": a.get("ivr"),
        "regra": sanitizar_texto(a.get("regra") or "", spot) if a.get("regra") else a.get("regra"),
        "reabertura": a.get("reabertura"),
        "marcada_em": a.get("marcada_em"),
        "dte": a.get("dte"),
        "fechada_em": a.get("fechada_em"),
        "motivo": a.get("motivo"),
        "dias": a.get("dias"),
    }
    n["pernas"] = [_san_perna_placar(p, spot) for p in (a.get("pernas") or [])]
    # retorno sobre a margem; se não houver margem, % do crédito
    if a.get("pl") is not None and a.get("margem"):
        n["ret_margem_pct"] = _pct(a.get("pl"), a.get("margem"))
    elif a.get("resultado") is not None and a.get("margem"):
        n["ret_margem_pct"] = _pct(a.get("resultado"), a.get("margem"))
    if a.get("pl") is not None and a.get("credito"):
        n["ret_credito_pct"] = _pct(a.get("pl"), a.get("credito"))
    elif a.get("resultado") is not None and a.get("credito"):
        n["ret_credito_pct"] = _pct(a.get("resultado"), a.get("credito"))
    if a.get("atual") is not None and a.get("credito"):
        n["captura_pct"] = _pct((_num(a.get("credito")) or 0) - (_num(a.get("atual")) or 0), a.get("credito"))
    return {k: v for k, v in n.items() if v is not None}


def _san_metricas(m, inicial):
    if not isinstance(m, dict):
        return m
    n = {k: v for k, v in m.items() if k not in CHAVES_PROIBIDAS and k not in {"por_regime", "calibracao", "resultado", "expectativa", "dd_max"}}
    if m.get("ret_margem_pct") is None and m.get("resultado") is not None and inicial:
        n["ret_conta_pct"] = _pct(m.get("resultado"), inicial)
    elif m.get("resultado") is not None and inicial:
        n["ret_conta_pct"] = _pct(m.get("resultado"), inicial)
    if m.get("dd_max") is not None and inicial:
        n["dd_pct"] = _pct(m.get("dd_max"), inicial)
    regs = []
    for r in m.get("por_regime") or []:
        if not isinstance(r, dict):
            continue
        nr = {"regime": r.get("regime"), "n": r.get("n"), "acerto_pct": r.get("acerto_pct")}
        if r.get("resultado") is not None and inicial:
            nr["ret_conta_pct"] = _pct(r.get("resultado"), inicial)
        regs.append(nr)
    if regs:
        n["por_regime"] = regs
    if m.get("calibracao"):
        cal = []
        for c in m.get("calibracao") or []:
            if isinstance(c, dict):
                cal.append({k: c[k] for k in c if k not in CHAVES_PROIBIDAS and k != "resultado"})
        n["calibracao"] = cal
    if m.get("nome"):
        n["nome"] = m.get("nome")
    return n


def _san_placar(P):
    if not isinstance(P, dict):
        return P
    conta = P.get("conta") or {}
    inicial = _num(conta.get("inicial")) or 100000.0
    spots = {}
    n = {
        "atualizado": P.get("atualizado"),
        "avisos": [sanitizar_texto(a) if isinstance(a, str) else a for a in (P.get("avisos") or [])],
    }
    regras = P.get("regras")
    if isinstance(regras, dict):
        n["regras"] = {k: sanitizar_texto(v) if isinstance(v, str) else v for k, v in regras.items() if k not in ("custo", "preco", "margem")}
    n["abertas"] = [_san_trade(a, spots) for a in (P.get("abertas") or [])]
    n["fechadas"] = [_san_trade(a, spots) for a in (P.get("fechadas") or [])]
    mets = {}
    for t, m in (P.get("metricas") or {}).items():
        mets[t] = _san_metricas(m, inicial)
    n["metricas"] = mets
    if conta:
        c = {
            "retorno_pct": conta.get("retorno_pct"),
            "dd_pct": conta.get("dd_pct"),
            "tipos": conta.get("tipos"),
        }
        if conta.get("realizado") is not None:
            c["realizado_pct"] = _pct(conta.get("realizado"), inicial)
        if conta.get("em_aberto") is not None:
            c["em_aberto_pct"] = _pct(conta.get("em_aberto"), inicial)
        curva = []
        for p in conta.get("curva") or []:
            if isinstance(p, dict) and p.get("capital") is not None:
                curva.append({"data": p.get("data"), "retorno_pct": _pct((_num(p["capital"]) or 0) - inicial, inicial)})
            elif isinstance(p, dict) and p.get("retorno_pct") is not None:
                curva.append({"data": p.get("data"), "retorno_pct": p.get("retorno_pct")})
        c["curva"] = curva
        mg = conta.get("margem") or {}
        if mg:
            c["uso"] = {k: mg[k] for k in ("atual_pct", "media_pct", "pico_pct", "abertas") if k in mg}
        ex = conta.get("exposicao") or {}
        if ex:
            c["exposicao"] = {k: ex[k] for k in ("puts", "calls", "risco_puts_pct", "indices", "ativos") if k in ex}
        fd = conta.get("fora_da_conta") or {}
        if fd:
            c["fora_da_conta"] = {
                "fechadas": fd.get("fechadas"),
                "abertas": fd.get("abertas"),
                "realizado_pct": _pct(fd.get("realizado"), inicial),
                "em_aberto_pct": _pct(fd.get("em_aberto"), inicial),
            }
        n["conta"] = c
    ex = P.get("extras")
    if isinstance(ex, dict):
        ne = {k: ex[k] for k in ("sharpe", "sharpe_dias", "sharpe_min_dias", "seq_perdas_max", "seq_perdas_atual") if k in ex}
        mensal = []
        for m in ex.get("mensal") or []:
            mensal.append({
                "mes": m.get("mes"),
                "n": m.get("n"),
                "ret_pct": m.get("ret_pct"),
                "acerto_pct": m.get("acerto_pct"),
            })
        ne["mensal"] = mensal
        pv = []
        for v in ex.get("por_versao") or []:
            item = {"regra": v.get("regra"), "n": v.get("n"), "abertas": v.get("abertas"), "acerto_pct": v.get("acerto_pct")}
            if v.get("resultado") is not None:
                item["ret_conta_pct"] = _pct(v.get("resultado"), inicial)
            pv.append(item)
        ne["por_versao"] = pv
        rb = ex.get("reaberturas") or {}
        ne["reaberturas"] = {
            "n": rb.get("n", 0),
            "fechadas": rb.get("fechadas", 0),
            "ret_conta_pct": _pct(rb.get("resultado"), inicial) if rb.get("resultado") is not None else None,
        }
        n["extras"] = ne
    return n


def _san_grito_op(o):
    if not isinstance(o, dict):
        return o
    spot = o.get("spot")
    n = {
        "symbol": o.get("symbol"),
        "ivr": o.get("ivr"),
        "ivr_davi": o.get("ivr_davi"),
        "estrutura": o.get("estrutura"),
        "lado": o.get("lado"),
        "venc": o.get("venc"),
        "dte": o.get("dte"),
        "exp_type": o.get("exp_type"),
        "ret_margem_pct": o.get("ret_margem_pct"),
        "pop": o.get("pop"),
        "p50": o.get("p50"),
        "tipo": o.get("tipo"),
        "titulo": o.get("titulo"),
        "indicativo": o.get("indicativo"),
    }
    if o.get("put_wall") is not None:
        n["put_wall_pct"] = _dist(o.get("put_wall"), spot)
    if o.get("call_wall") is not None:
        n["call_wall_pct"] = _dist(o.get("call_wall"), spot)
    pernas = []
    for p in o.get("pernas") or []:
        if not isinstance(p, dict):
            continue
        pernas.append({
            "lado": p.get("lado"),
            "delta": p.get("delta"),
            "abs_delta": p.get("abs_delta"),
            "otm": p.get("otm"),
            "spread_pct": p.get("spread_pct"),
            "dist_pct": _dist(p.get("strike"), spot),
            "pop": p.get("pop"),
            "p50": p.get("p50"),
        })
    n["pernas"] = pernas
    if isinstance(o.get("opcao_indice"), dict):
        n["opcao_indice"] = _san_grito_op(o["opcao_indice"])
    return n


def _san_mapa(M, spots):
    if not isinstance(M, dict):
        return M
    n = {k: M[k] for k in M if k not in ("ativos", "grito")}
    ativos = []
    for a in M.get("ativos") or []:
        if not isinstance(a, dict):
            continue
        spot = a.get("spot") or spots.get(a.get("symbol"))
        na = {
            "symbol": a.get("symbol"),
            "apto_0dte": a.get("apto_0dte"),
            "apto_45dte": a.get("apto_45dte"),
            "motivos_0dte": [sanitizar_texto(x, spot) if isinstance(x, str) else x for x in (a.get("motivos_0dte") or [])],
            "motivos_45dte": [sanitizar_texto(x, spot) if isinstance(x, str) else x for x in (a.get("motivos_45dte") or [])],
            "ivr_davi": a.get("ivr_davi"),
        }
        if isinstance(a.get("regime0dte"), dict):
            r = a["regime0dte"]
            na["regime0dte"] = {k: r[k] for k in r if k not in ("gex_bi", "gex_txt")}
        if isinstance(a.get("faixa45"), dict):
            f = a["faixa45"]
            nf = {"janela": f.get("janela")}
            if isinstance(f.get("put_wall"), dict):
                nf["put_wall_pct"] = f["put_wall"].get("dist_pct")
            if isinstance(f.get("call_wall"), dict):
                nf["call_wall_pct"] = f["call_wall"].get("dist_pct")
            if isinstance(f.get("flip"), dict):
                nf["flip_pct"] = {k: f["flip"][k] for k in ("dist_de_pct", "dist_ate_pct") if k in f["flip"]}
            if isinstance(f.get("max_pain"), dict):
                nf["max_pain"] = {"dist_pct": f["max_pain"].get("dist_pct"), "venc": f["max_pain"].get("venc")}
            na["faixa45"] = nf
        if isinstance(a.get("vol"), dict):
            na["vol"] = _san_vol(a["vol"], spot)
        if isinstance(a.get("venda"), dict):
            nv = {}
            for jk, jv in a["venda"].items():
                nv[jk] = _san_venda(jv, spot) if isinstance(jv, dict) else jv
            na["venda"] = nv
        if isinstance(a.get("45dte_davi"), dict):
            na["45dte_davi"] = _san_venda({"davi": a["45dte_davi"], "exp": a["45dte_davi"].get("exp"), "dte": a["45dte_davi"].get("dte")}, spot).get("davi")
        ativos.append(na)
    n["ativos"] = ativos
    G = M.get("grito")
    if isinstance(G, dict):
        n["grito"] = {
            "criterio": _andar_generico(G.get("criterio"), None),
            "pregao_aberto": G.get("pregao_aberto"),
            "operacoes": [_san_grito_op(o) for o in (G.get("operacoes") or [])],
            "pulados": [
                {**p, "motivo": sanitizar_texto(p.get("motivo") or "", spots.get(p.get("symbol")))}
                if isinstance(p, dict) else p
                for p in (G.get("pulados") or [])
            ],
            "aviso": sanitizar_texto(G.get("aviso") or "") if G.get("aviso") else G.get("aviso"),
        }
    if M.get("aviso"):
        n["aviso"] = sanitizar_texto(M["aviso"])
    return n


def sanitizar_dados(D):
    if not isinstance(D, dict):
        return D
    spots = {}
    for k, v in D.items():
        if k != "meta" and isinstance(v, dict) and v.get("spot") is not None:
            spots[k] = v.get("spot")
    out = {}
    for k, v in D.items():
        if k == "meta":
            continue
        out[k] = _san_ticker(v) if isinstance(v, dict) else v
    meta = dict(D.get("meta") or {})
    stamp = meta.get("stamp") or ""
    # tira preços do carimbo: "SPY 723,04 · QQQ 662,36"
    stamp = re.sub(r"\s*·\s*[A-Z][A-Z0-9.\-]{0,5}\s+\d[\d.,]*", "", stamp)
    stamp = sanitizar_texto(stamp)
    stamp = stamp.replace("Dados tastytrade", "Dados de mercado")
    meta["stamp"] = stamp
    if "mapa" in meta:
        meta["mapa"] = _san_mapa(meta.get("mapa"), spots)
    if "placar" in meta:
        meta["placar"] = _san_placar(meta.get("placar"))
    if isinstance(meta.get("conferencia"), list):
        meta["conferencia"] = [
            {**a, "msg": sanitizar_texto(a.get("msg") or "", spots.get(a.get("ativo")))} if isinstance(a, dict) else a
            for a in meta["conferencia"]
        ]
    if isinstance(meta.get("ivrank"), dict):
        meta["ivrank"] = _andar_generico(meta["ivrank"], None)
    meta["sanitizado"] = True
    out["meta"] = meta
    return out


def problemas_em(obj, caminho=""):
    erros = []
    if isinstance(obj, dict):
        for k, v in obj.items():
            if k in CHAVES_PROIBIDAS or k in {"credito", "strike"}:
                erros.append(f"campo proibido '{caminho}{k}'")
            erros.extend(problemas_em(v, f"{caminho}{k}."))
    elif isinstance(obj, list):
        for i, v in enumerate(obj):
            erros.extend(problemas_em(v, f"{caminho}{i}."))
    elif isinstance(obj, str):
        if TEXTO_DOLAR.search(obj) or "$" in obj:
            erros.append(f"texto com dólar em '{caminho.rstrip('.')}': {obj[:80]!r}")
        if OCC.search(obj):
            erros.append(f"símbolo OCC (strike) em '{caminho.rstrip('.')}'")
    return erros


def _extrair_D(html):
    m = re.search(r"const D=(\{.*?\});\s*\nconst fmt=", html, re.S)
    if not m:
        # fallback: line with const D=
        m = re.search(r"const D=(\{.*\});", html)
    if not m:
        raise ValueError("não achei const D= no index.html do Mercúrio")
    return json.loads(m.group(1)), m.start(1), m.end(1)


def patch_html(html, Dsan):
    # tira title/robots que o gerador coloca no body
    html = re.sub(r'<meta name="robots" content="noindex, nofollow">\s*', "", html)
    html = re.sub(r"<title>Mercúrio · GEX</title>\s*", "", html)
    html = re.sub(r"<!doctype html>\s*<html[^>]*>\s*<head>", "<!doctype html>" + HEAD_TAGS, html, count=1, flags=re.I)
    html = re.sub(r'<html(?![^>]*lang=)', '<html lang="pt-BR"', html, count=1)
    if 'lang="pt-BR"' not in html[:400]:
        html = html.replace("<html>", '<html lang="pt-BR">', 1)
    if 'name="robots"' not in html[:2500]:
        html = html.replace("<title>Mercúrio · GEX</title>", '<title>Mercúrio · GEX</title>\n<meta name="robots" content="noindex, nofollow">', 1)
    if 'rel="icon"' not in html[:3000]:
        html = html.replace("<title>Mercúrio · GEX</title>", '<title>Mercúrio · GEX</title>\n<link rel="icon" href="../../assets/img/favicon.ico" sizes="any">', 1)
    if 'name="description"' not in html[:3000]:
        html = html.replace(
            "<title>Mercúrio · GEX</title>",
            '<meta name="description" content="Painel Mercúrio (GEX) de Rafael Felizola. Uso interno no Discord. Resultados só em porcentagem. Não é recomendação de investimento.">\n<title>Mercúrio · GEX</title>',
            1,
        )

    Djson = json.dumps(Dsan, ensure_ascii=False, separators=(",", ":"))
    html = re.sub(r"const D=\{.*?\};\s*\nconst fmt=", "const D=" + Djson + ";\nconst fmt=", html, count=1, flags=re.S)

    # helpers de nível em %
    old_fmt = 'const fmt=n=>(n==null||isNaN(n))?"—":Number(n).toLocaleString("pt-BR",{maximumFractionDigits:2});'
    new_fmt = (
        'const fmt=n=>(n==null||isNaN(n))?"—":Number(n).toLocaleString("pt-BR",{maximumFractionDigits:2});'
        'const pctNivel=x=>{if(x==null||isNaN(x))return "—";const p=Number(x);return (p>0?"+":p<0?"−":"")+Math.abs(p).toFixed(2).replace(".",",")+"%"};'
        'const distDe=(nivel,spot)=>{if(nivel==null||isNaN(nivel))return null;if(spot)return (Number(nivel)-Number(spot))/Number(spot)*100;return Number(nivel)};'
        'const mostraNivel=(nivel,spot)=>pctNivel(distDe(nivel,spot));'
    )
    if "pctNivel=" not in html:
        html = html.replace(old_fmt, new_fmt, 1)

    html = html.replace(
        'function pct(x,spot){if(x==null||!spot)return "";const p=(x-spot)/spot*100;return (p>0?"+":"")+p.toFixed(2).replace(".",",")+"%"}',
        'function pct(x,spot){if(x==null)return "";if(!spot)return pctNivel(x);const p=(x-spot)/spot*100;return (p>0?"+":"")+p.toFixed(2).replace(".",",")+ "%"}'.replace('+ "%"', '+"%"'),
        1,
    )

    # loadFile: dados sanitizados não têm spot
    html = html.replace(
        'if(!n||!n.meta||!Object.keys(n).some(k=>k!=="meta"&&n[k]&&n[k].spot!=null))return;',
        'if(!n||!n.meta||!Object.keys(n).some(k=>k!=="meta"&&n[k]&&n[k].lv0))return;',
        1,
    )

    html = _patch_renderers(html)
    return html


def _patch_renderers(html):
    # volume em contratos, sem US$
    html = html.replace(
        '`<span class="vf" title="Volume financeiro negociado no strike ${fmt(l[0])}: calls $${usd(P.vc)} (${fmt(P.nc)} contratos) · puts $${usd(P.vp)} (${fmt(P.np)} contratos)${P.oi!=null?` · OI de ontem ${fmt(P.oi)} contratos`:""}. Prêmio = contratos × preço × 100 (aprox.: preço do fim da rodada)."><span class="vcv${P.vc>=P.vp?" dom":""}">${P.fx!==undefined?`<i class="fx" title="Fluxo novo: volume do dia ${P.fx!=null?`= ${fmt(P.fx)}× o`:"acima do"} OI de ontem neste strike. O GEX daqui usa o OI de ontem e pode estar desatualizado.">●</i>`:""}${usd(P.vc)}</span><span class="vsep"> · </span><span class="vpv${P.vp>P.vc?" dom":""}">${usd(P.vp)}</span></span>`',
        '`<span class="vf" title="Volume negociado neste nível: calls ${fmt(P.nc)} contratos · puts ${fmt(P.np)} contratos${P.oi!=null?` · OI de ontem ${fmt(P.oi)} contratos`:""}."><span class="vcv${(P.nc||0)>=(P.np||0)?" dom":""}">${P.fx!==undefined?`<i class="fx" title="Fluxo novo: volume do dia ${P.fx!=null?`= ${fmt(P.fx)}× o`:"acima do"} OI de ontem neste nível. O GEX daqui usa o OI de ontem e pode estar desatualizado.">●</i>`:""}${fmt(P.nc)}</span><span class="vsep"> · </span><span class="vpv${(P.np||0)>(P.nc||0)?" dom":""}">${fmt(P.np)}</span></span>`',
    )
    html = html.replace(
        '`<span class="prm" title="Prêmio da ${l[0]<d.spot?"put":"call"} ${fmt(l[0])} (${(wv?d.otm45:d.otm0)?(wv?d.otm45:d.otm0).exp:""}): mid ${f2p(P.pr)} · bid ${f2p(P.pb)} / ask ${f2p(P.pa)} · US$ ${Math.round(P.pr*100).toLocaleString("pt-BR")} por contrato (mid) · US$ ${Math.round(P.pb*100).toLocaleString("pt-BR")} pelo bid">${f2p(P.pr)}</span>`',
        '`<span class="prm" title="Prêmio omitido no site público (só porcentagens). OTM ${P.otm??"—"}%.">${P.otm==null?"—":P.otm+"%"}</span>`',
    )
    html = html.replace(
        '`<span class="sbh ${P.sb>0?"up":P.sb<0?"dn":""}" title="Prêmio ${f2p(P.pr)} · pela HV30 ${f2p(P.hv)} · diferença ${sgn(P.sb)} (${P.pr>0?Math.round(P.sb/P.pr*100):0}% do prêmio)">${sgn(P.sb)}</span>`',
        '`<span class="sbh ${P.sb>0?"up":P.sb<0?"dn":""}" title="Diferença vs HV em % do prêmio">${P.pr>0&&P.sb!=null?Math.round(P.sb/P.pr*100)+"%":"—"}</span>`',
    )
    html = html.replace(
        '`<span class="prm-m">${f2p(P.pr)}${P.sb!=null?` <span class="${P.sb>0?"up":"dn"}">${sgn(P.sb)}</span>`:""}</span>`',
        '`<span class="prm-m">${P.otm==null?"":P.otm+"%"}</span>`',
    )
    html = html.replace(
        'const lv=[...levels,[d.spot,"spot","PREÇO AGORA",""]].sort((a,b)=>b[0]-a[0]);',
        'const lv=[...levels,[d.spot!=null?d.spot:0,"spot","PREÇO AGORA",""]].sort((a,b)=>b[0]-a[0]);',
    )
    html = html.replace("l[0]<d.spot", "(d.spot!=null?l[0]<d.spot:l[0]<0)")
    html = html.replace(
        '<td>${fmt(d.spot)}</td>${rg0(t)}${rg45(t)}${ap0(t)}<td>${fmt(c.cw)}</td><td>${fmt(c.pw)}</td><td title="${esc(c.flipTxt||"")}">${c.flip==null?"—":Number(c.flip).toFixed(1).replace(".",",")}</td>',
        '${rg0(t)}${rg45(t)}${ap0(t)}<td>${c.cw_pct==null?"—":pctNivel(c.cw_pct)}</td><td>${c.pw_pct==null?"—":pctNivel(c.pw_pct)}</td><td>${c.flip_pct==null?"—":pctNivel(c.flip_pct)}</td>',
    )
    html = html.replace('fmt(l[0])', 'mostraNivel(l[0],d.spot)')
    html = html.replace('fmt(d.spot)', 'mostraNivel(0,null)')
    html = html.replace("${fmt(d.spot)}", "${mostraNivel(0,null)}")
    html = html.replace("Leitura rápida · ${t} ${fmt(d.spot)}", "Leitura rápida · ${t}")
    html = html.replace("Mapa de preços · ${esc(t)} ${fmt(d.spot)}", "Mapa de preços · ${esc(t)}")
    html = html.replace('<span class="h-p">Preço</span>', '<span class="h-p">Dist.</span>')
    html = html.replace(
        'title="Volume financeiro (US$) negociado no pregão no strike: calls · puts; o lado maior em negrito">US$ <span class="hc">Calls</span> · <span class="hp">Puts</span>',
        'title="Contratos negociados no pregão neste nível: calls · puts; o lado maior em negrito">Contr. <span class="hc">Calls</span> · <span class="hp">Puts</span>',
    )
    html = html.replace("no Vol. US$ = volume do dia", "no Vol. = volume do dia")
    html = html.replace("Passe o mouse para ver bid/ask e US$ por contrato.", "Prêmio em dólar omitido; fica a probabilidade OTM.")
    html = html.replace("US$ Calls · Puts = volume financeiro negociado no pregão naquele strike, separado em calls (verde) e puts (vermelho), lado maior em negrito; prêmio = contratos × preço × 100",
                        "Contr. Calls · Puts = contratos negociados no pregão naquele nível, separados em calls (verde) e puts (vermelho), lado maior em negrito")
    html = html.replace('spot ${fmt(spot)}', 'agora')
    html = html.replace('"spot "+fmt(spot)', '"agora"')
    html = html.replace("${Math.round(v)}", "${pctNivel(distDe(v,spot))}")
    html = html.replace("`${s}`", "`${pctNivel(s)}`")  # may be too broad; check later

    # ATR: campos já em %
    html = html.replace("${f2(A.atr)}", "${A.atr_pct!=null?pctNivel(A.atr_pct).replace('+','')+' do preço':(A.pct!=null?String(A.pct).replace('.',',')+'%':'—')}")
    html = html.replace("${f2(R.teto)}", "${pctNivel(R.teto_pct)}")
    html = html.replace("${f2(R.piso)}", "${pctNivel(R.piso_pct)}")
    html = html.replace("${f2(A.tr)}", "${A.tr_pct!=null?String(A.tr_pct).replace('.',',')+'%':'—'}")
    html = html.replace("${f2(R.hi_ref-R.lo_ref)}", "${(R.hi_ref_pct!=null&&R.lo_ref_pct!=null)?pctNivel(R.hi_ref_pct-R.lo_ref_pct):'—'}")
    html = html.replace("${f2(A.lo)}–${f2(A.hi)}", "${pctNivel(A.lo_pct)}–${pctNivel(A.hi_pct)}")
    html = html.replace("${f2(A.pc)}", "${pctNivel(A.pc_pct)}")

    # Ativos escolhidos: sem preço/walls/flip absolutos
    html = html.replace(
        'const H=["Ativo","Preço","Regime 0DTE","Regime 45 DTE","0DTE","Call wall","Put wall","Flip","IV Rank","Corr SPY"];',
        'const H=["Ativo","Regime 0DTE","Regime 45 DTE","0DTE","Call wall","Put wall","Flip","IV Rank","Corr SPY"];',
    )
    html = html.replace(
        '<td>${fmt(d.spot)}</td>${rg0(t)}${rg45(t)}${ap0(t)}<td>${fmt(c.cw)}</td><td>${fmt(c.pw)}</td><td title="${esc(c.flipTxt||"")}">${c.flip==null?"—":Number(c.flip).toFixed(1).replace(".",",")}</td>',
        '${rg0(t)}${rg45(t)}${ap0(t)}<td>${c.cw_pct==null?"—":pctNivel(c.cw_pct)}</td><td>${c.pw_pct==null?"—":pctNivel(c.pw_pct)}</td><td>${c.flip_pct==null?"—":pctNivel(c.flip_pct)}</td>',
    )

    # O Grito
    html = html.replace(
        'const n=(x,c=2)=>x==null?"—":Number(x).toFixed(c).replace(".",","), pc=(x,c=1)=>x==null?"—":n(x,c)+"%", us=x=>x==null?"—":"US$ "+Number(x).toLocaleString("pt-BR");',
        'const n=(x,c=2)=>x==null?"—":Number(x).toFixed(c).replace(".",","), pc=(x,c=1)=>x==null?"—":n(x,c)+"%";',
    )
    html = html.replace(
        'const perna=p=>`<div class="go"><b>${esc(p.opcao||"")}</b><small>${p.lado==="put"?"Put":"Call"} vendida ${fmt(p.strike)}${p.delta!=null?` · Δ ${n(p.delta,2)}`:""}${p.theo!=null?` · THEO ${n(p.theo,2)}`:""}${p.otm!=null?` · OTM ${n(p.otm,1)}%`:""} · bid/ask ${n(p.bid)} / ${n(p.ask)}${p.spread_pct!=null?" · spread "+n(p.spread_pct,0)+"%":""}</small></div>`;',
        'const perna=p=>`<div class="go"><b>${p.lado==="put"?"Put":"Call"} vendida</b><small>${p.dist_pct!=null?pctNivel(p.dist_pct)+" do preço":""}${p.delta!=null?` · Δ ${n(p.delta,2)}`:""}${p.otm!=null?` · OTM ${n(p.otm,1)}%`:""}${p.spread_pct!=null?" · spread "+n(p.spread_pct,0)+"%":""}</small></div>`;',
    )
    html = html.replace(
        'const uc=v=>v==null?"—":"US$ "+n(v/100,Math.abs(v/100)<1?3:2);',
        'const uc=v=>v==null?"—":"—";',
    )
    html = html.replace(
        '<div class="gr">${kv("Retorno s/ margem",pc(o.ret_margem_pct,2),"big")}${kv("Crédito estimado",us(o.credito))}${kv("Margem req.",us(o.margem))}</div>\n    <p class="gx gpc" title="Valores por contrato ÷ 100 (1 contrato = 100 cotas)">Por cota: crédito ${uc(o.credito)} · margem ${uc(o.margem)}</p>`;',
        '<div class="gr">${kv("Retorno s/ margem",pc(o.ret_margem_pct,2),"big")}${kv("PoP",pc(o.pop))}${kv("DTE",o.dte==null?"—":o.dte)}</div>`;',
    )
    html = html.replace(
        '<small>${fmt(o.spot)} · IV Rank ${o.ivr==null?"—":fmt(o.ivr)} · venc. ${esc(o.venc||"")} · ${o.dte} DTE</small>',
        '<small>IV Rank ${o.ivr==null?"—":fmt(o.ivr)} · venc. ${esc(o.venc||"")} · ${o.dte} DTE</small>',
    )
    html = html.replace(
        '${kv("PoP",pc(o.pop))}${kv("Put wall",o.put_wall==null?"—":fmt(o.put_wall))}${kv("Call wall",o.call_wall==null?"—":fmt(o.call_wall))}',
        '${kv("PoP",pc(o.pop))}${kv("Put wall",o.put_wall_pct==null?"—":pctNivel(o.put_wall_pct))}${kv("Call wall",o.call_wall_pct==null?"—":pctNivel(o.call_wall_pct))}',
    )
    html = html.replace(
        '<p class="gsh">${esc(m.symbol)} · opção (mesmo índice) · ${fmt(m.spot)}</p>',
        '<p class="gsh">${esc(m.symbol)} · opção (mesmo índice)</p>',
    )
    html = html.replace(
        "Crédito estimado = (mid − 25% do spread) × 100; fora do pregão, mid. Margem Reg-T estimada.",
        "Retorno sobre a margem em %. Valores em dólar e níveis absolutos não são publicados.",
    )

    # Placar
    html = html.replace(
        'const us=x=>x==null?"—":(x<0?"−":x>0?"+":"")+"US$ "+n(Math.abs(x),2), pc=(x,c=1)=>x==null?"—":n(x,c)+"%", sg=x=>x==null?"":x>0?"pos":x<0?"neg":"";',
        'const pc=(x,c=1)=>x==null?"—":n(x,c)+"%", sg=x=>x==null?"":x>0?"pos":x<0?"neg":"";',
    )
    html = html.replace(
        'const pe=a=>(a.pernas||[]).map(x=>fmt(x.strike)+(x.lado==="call"?"c":"p")).join(" / ");',
        'const pe=a=>(a.pernas||[]).map(x=>(x.dist_pct==null?"—":pctNivel(x.dist_pct))+(x.lado==="call"?" c":" p")).join(" / ");',
    )
    html = html.replace(
        '<div class="big"><b class="${sg(m.resultado)}">${us(m.resultado)}</b><span class="${sg(m.ret_margem_pct)}">${pc(m.ret_margem_pct,2)} s/ margem</span></div>',
        '<div class="big"><b class="${sg(m.ret_margem_pct)}">${pc(m.ret_margem_pct,2)}</b><span>s/ margem</span></div>',
    )
    html = html.replace(
        '${mini("Profit factor",n(m.profit_factor))}${mini("Payoff",n(m.payoff))}${mini("Expectativa / op.",us(m.expectativa),sg(m.expectativa))}${mini("Drawdown máx.",us(m.dd_max),m.dd_max<0?"neg":"")}',
        '${mini("Profit factor",n(m.profit_factor))}${mini("Payoff",n(m.payoff))}${mini("Retorno na conta",pc(m.ret_conta_pct,2),sg(m.ret_conta_pct))}${mini("Drawdown máx.",pc(m.dd_pct,2),m.dd_pct<0?"neg":"")}',
    )
    html = html.replace(
        'const pos=a=>{const t=tp(a),cap=a.atual!=null&&a.credito?(a.credito-a.atual)/a.credito*100:null,w=cap==null?0:Math.max(0,Math.min(100,cap/50*100));',
        'const pos=a=>{const t=tp(a),cap=a.captura_pct!=null?a.captura_pct:null,w=cap==null?0:Math.max(0,Math.min(100,cap/50*100));',
    )
    html = html.replace(
        '<div class="k">Crédito <b>${us(a.credito).replace("+","")}</b> · margem ${us(a.margem).replace("+","")}</div>\n      <div class="pl"><b class="${sg(a.pl)}">${a.pl==null?"aguarda marcação":us(a.pl)}</b><span>${cap==null?"aberta "+dd(a.aberta_em):"rumo ao alvo de 50%: "+n(cap,0)+"%"}</span></div>',
        '<div class="k">Retorno s/ margem <b>${pc(a.ret_margem_pct,2)}</b></div>\n      <div class="pl"><b class="${sg(a.ret_credito_pct)}">${a.ret_credito_pct==null?"aguarda marcação":pc(a.ret_credito_pct,2)}</b><span>${cap==null?"aberta "+dd(a.aberta_em):"rumo ao alvo de 50%: "+n(cap,0)+"%"}</span></div>',
    )
    html = html.replace(
        '· linha tracejada = US$ ${n(C.inicial,0)} iniciais',
        '· linha tracejada = 0% (início)',
    )
    html = html.replace(
        'const W=600,H=110,pd=6,vs=curva.map(p=>p.capital).concat([C.inicial]),lo=Math.min(...vs),hi=Math.max(...vs),rg=(hi-lo)||1;\n    const X=i=>pd+i*(W-2*pd)/(curva.length-1),Y=v=>H-pd-(v-lo)*(H-2*pd)/rg;\n    const ln=curva.map((p,i)=>(i?"L":"M")+X(i).toFixed(1)+" "+Y(p.capital).toFixed(1)).join(" "),up=C.atual>=C.inicial;',
        'const W=600,H=110,pd=6,vs=curva.map(p=>p.retorno_pct).concat([0]),lo=Math.min(...vs),hi=Math.max(...vs),rg=(hi-lo)||1;\n    const X=i=>pd+i*(W-2*pd)/(curva.length-1),Y=v=>H-pd-(v-lo)*(H-2*pd)/rg;\n    const ln=curva.map((p,i)=>(i?"L":"M")+X(i).toFixed(1)+" "+Y(p.retorno_pct).toFixed(1)).join(" "),up=(curva[curva.length-1].retorno_pct||0)>=0;',
    )
    html = html.replace(
        'Y(C.inicial)',
        'Y(0)',
    )
    html = html.replace(
        '<div class="t">Conta simulada · US$ ${n(C.inicial,0)} hipotéticos</div><div class="v ${sg(C.atual-C.inicial)}">US$ ${n(C.atual,2)}</div>\n      <div class="s"><span>Retorno <b class="${sg(C.retorno_pct)}">${pc(C.retorno_pct,2)}</b></span><span>Drawdown máx. <b class="${C.dd_pct<0?"neg":""}">${pc(C.dd_pct,2)}</b></span><span>Realizado <b class="${sg(C.realizado)}">${us(C.realizado)}</b></span><span>Em aberto <b class="${sg(C.em_aberto)}">${us(C.em_aberto)}</b></span></div>${C.margem?`<div class="s"><span>Margem em uso <b>US$ ${n(C.margem.atual,0)}</b> (${pc(C.margem.atual_pct,1)} da conta)</span><span>Média <b>US$ ${n(C.margem.media,0)}</b> (${pc(C.margem.media_pct,1)})</span><span>Pico <b>US$ ${n(C.margem.pico,0)}</b> (${pc(C.margem.pico_pct,1)})</span></div>`:""}${C.exposicao?`<div class="s" title="2026.12.21-2: risco da carteira aberta. Put vendida: perda máxima se o ativo for a zero (strike × 100 − crédito). Call vendida: risco sem limite."><span>Exposição <b>${C.exposicao.puts}</b> put${C.exposicao.puts===1?"":"s"} vendida${C.exposicao.puts===1?"":"s"} (alta) · <b>${C.exposicao.calls}</b> call${C.exposicao.calls===1?"":"s"} (baixa, sem limite)</span><span>Risco máx. das puts <b>US$ ${n(C.exposicao.risco_puts,0)}</b> (${pc(C.exposicao.risco_puts_pct,1)} da conta)</span><span>Em índices <b>${C.exposicao.indices}</b></span></div>`:""}',
        '<div class="t">Conta simulada · retorno hipotético</div><div class="v ${sg(C.retorno_pct)}">${pc(C.retorno_pct,2)}</div>\n      <div class="s"><span>Retorno <b class="${sg(C.retorno_pct)}">${pc(C.retorno_pct,2)}</b></span><span>Drawdown máx. <b class="${C.dd_pct<0?"neg":""}">${pc(C.dd_pct,2)}</b></span><span>Realizado <b class="${sg(C.realizado_pct)}">${pc(C.realizado_pct,2)}</b></span><span>Em aberto <b class="${sg(C.em_aberto_pct)}">${pc(C.em_aberto_pct,2)}</b></span></div>${C.uso?`<div class="s"><span>Margem em uso <b>${pc(C.uso.atual_pct,1)}</b> da conta</span><span>Média <b>${pc(C.uso.media_pct,1)}</b></span><span>Pico <b>${pc(C.uso.pico_pct,1)}</b></span></div>`:""}${C.exposicao?`<div class="s" title="Risco da carteira aberta, em % da conta. Call vendida: risco sem limite."><span>Exposição <b>${C.exposicao.puts}</b> put${C.exposicao.puts===1?"":"s"} vendida${C.exposicao.puts===1?"":"s"} (alta) · <b>${C.exposicao.calls}</b> call${C.exposicao.calls===1?"":"s"} (baixa, sem limite)</span><span>Risco máx. das puts <b>${pc(C.exposicao.risco_puts_pct,1)}</b> da conta</span><span>Em índices <b>${C.exposicao.indices}</b></span></div>`:""}',
    )
    html = html.replace("<span>US$ 1 por contrato por ponta</span>", "<span>Custo por ponta incluso no %</span>")
    html = html.replace(
        '`<td class="${sg(r.resultado)}">${us(r.resultado)} · ${r.n} op. · ${pc(r.acerto_pct)}</td>`',
        '`<td class="${sg(r.ret_conta_pct)}">${pc(r.ret_conta_pct,2)} · ${r.n} op. · ${pc(r.acerto_pct)}</td>`',
    )
    html = html.replace(
        '(${rb.fechadas} fechada(s), <b class="${sg(rb.resultado)}">${us(rb.resultado)}</b>)',
        '(${rb.fechadas} fechada(s), <b class="${sg(rb.ret_conta_pct)}">${pc(rb.ret_conta_pct,2)}</b>)',
    )
    html = html.replace(
        '<th>Mês</th><th>Fechadas</th><th>Resultado</th><th>% da conta</th><th>Acerto</th>',
        '<th>Mês</th><th>Fechadas</th><th>% da conta</th><th>Acerto</th>',
    )
    html = html.replace(
        '<td>${m.n}</td><td class="${sg(m.resultado)}">${us(m.resultado)}</td><td class="${sg(m.ret_pct)}">${String(m.ret_pct).replace(".",",")}%</td>',
        '<td>${m.n}</td><td class="${sg(m.ret_pct)}">${String(m.ret_pct).replace(".",",")}%</td>',
    )
    html = html.replace(
        '<th>Conjunto de regras na abertura</th><th>Fechadas</th><th>Abertas</th><th>Resultado</th><th>Acerto</th>',
        '<th>Conjunto de regras na abertura</th><th>Fechadas</th><th>Abertas</th><th>% da conta</th><th>Acerto</th>',
    )
    html = html.replace(
        '<td class="${sg(v.resultado)}">${us(v.resultado)}</td>',
        '<td class="${sg(v.ret_conta_pct)}">${pc(v.ret_conta_pct,2)}</td>',
    )
    html = html.replace(
        '<th>Ativo</th><th>Strikes</th><th>Período</th><th>Motivo</th><th>Crédito</th><th>Recompra</th><th>Resultado</th>',
        '<th>Ativo</th><th>Distância</th><th>Período</th><th>Motivo</th><th>Retorno s/ crédito</th>',
    )
    html = html.replace(
        '<td>${us(f.credito).replace("+","")}</td><td>${us(f.recompra).replace("+","")}</td><td class="${sg(f.resultado)}">${us(f.resultado)}</td>',
        '<td class="${sg(f.ret_credito_pct)}">${pc(f.ret_credito_pct,2)}</td>',
    )
    html = html.replace(
        "Conta de US$ 100.000 hipotéticos; a margem em uso mostra quanto da conta estaria comprometido.",
        "Conta simulada hipotética; resultados só em porcentagem. A margem em uso aparece só em % da conta.",
    )
    html = html.replace("Margem Reg-T do strangle = maior margem de um lado + prêmio do outro. ", "")
    html = html.replace("<small>${fmt(a.spot)}</small>", "")
    html = html.replace("Strikes para venda · ${t} ${fmt(d.spot)}", "Vendas · ${t}")
    html = html.replace("daquele strike", "daquele nível")
    html = html.replace("por strike", "por nível")
    html = html.replace("todos os strikes", "todos os níveis")
    html = html.replace("neste strike", "neste nível")
    html = html.replace("GEX líquido por strike", "GEX líquido por nível")
    html = html.replace("1º strike além da parede", "1º nível além da parede")
    html = html.replace("quanto do crédito já foi capturado", "quanto do ganho já foi capturado")
    html = html.replace("sem strike cotado além da parede", "sem nível cotado além da parede")
    html = html.replace("A escolha do strike continua", "A escolha do nível continua")
    html = html.replace("Os strikes além da faixa", "Os níveis além da faixa")
    html = html.replace("não indica strike nem monta operação", "não indica nível nem monta operação")
    html = html.replace("strike com OI casado", "nível com OI casado")
    html = html.replace("no strike", "no nível")
    html = html.replace("Crédito, margem e strikes não são publicados.", "Valores em dólar e níveis absolutos não são publicados.")
    html = html.replace("(Strike $751)", "(nível em %)")
    html = html.replace("strike com $ entre parênteses", "distância % entre parênteses")
    html = html.replace("strike em US$ ao lado do símbolo", "distância % ao lado da perna")
    html = html.replace(
        '<span class="stk">(Strike $${fmt(x.strike)})</span>',
        '<span class="stk">(${x.dist_pct==null?"—":pctNivel(x.dist_pct)})</span>',
    )
    html = html.replace(
        '${x.margem==null?"—":"US$ "+Number(x.margem).toLocaleString("pt-BR")}',
        '"—"',
    )
    html = html.replace("Prêmio = mark da tasty (US$ por ação);", "Prêmio em dólar omitido;")
    html = html.replace(".pconta{--c:var(--ink);", ".pconta{--c:var(--ink);")  # no-op keep
    html = html.replace("conta de US$ 100", "conta simulada em %")
    html = html.replace("strike em US$ ao lado do símbolo", "distância % ao lado da perna")

    # cards escondidos, mas o código ainda formata preço
    html = html.replace("<b>${c.cw}</b>", "<b>${c.cw_pct==null?'—':pctNivel(c.cw_pct)}</b>")
    html = html.replace("<b>${c.pw}</b>", "<b>${c.pw_pct==null?'—':pctNivel(c.pw_pct)}</b>")
    html = html.replace("${c.flipTxt||fmt(c.flip)}", "${c.flip_pct==null?'—':pctNivel(c.flip_pct)}")
    html = html.replace("<b>${c.mp}</b>", "<b>${c.mp_pct==null?'—':pctNivel(c.mp_pct)}</b>")
    html = html.replace("<td>${s.flip}</td>", "<td>${s.flip_txt||(s.flip_pct==null?'—':pctNivel(s.flip_pct))}</td>")
    html = html.replace("Curva de GEX por preço (US$ bi por 1%)", "Curva de GEX por distância (%)")
    html = html.replace("GEX líquido + (US$ mi/1%)", "GEX líquido +")
    html = html.replace("gamma ${c.regime===\"pos\"?\"positivo\":\"negativo\"} · ${c.net}",
                        "gamma ${c.regime===\"pos\"?\"positivo\":\"negativo\"}")

    # última linha de defesa: tira US$ / $ de literais restantes no JS de render
    html = html.replace("US$ ", "")
    html = html.replace("US$", "")
    return html


def carregar_atual():
    with open(ATUAL, encoding="utf-8") as fh:
        bruto = json.load(fh)
    if isinstance(bruto, dict) and isinstance(bruto.get("json"), str):
        return json.loads(bruto["json"])
    return bruto


def gravar_json(caminho, obj):
    with open(caminho, "w", encoding="utf-8") as fh:
        json.dump(obj, fh, ensure_ascii=False, indent=1)
        fh.write("\n")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true")
    args = ap.parse_args()

    if not os.path.isfile(ATUAL):
        print("ERRO: não achei", ATUAL)
        return 1

    D = carregar_atual()
    html = open(HTML, encoding="utf-8").read() if os.path.isfile(HTML) else ""

    if args.check:
        erros = problemas_em(D, "atual.json:")
        if html:
            cabeca = html[:3500]
            if 'lang="pt-BR"' not in cabeca:
                erros.append("index.html sem lang=pt-BR")
            if "noindex" not in cabeca:
                erros.append("index.html sem noindex")
            if 'name="description"' not in cabeca:
                erros.append("index.html sem meta description")
            if "favicon" not in cabeca:
                erros.append("index.html sem favicon")
            if "<title>" not in cabeca:
                erros.append("index.html sem title no head")
            try:
                Demb, _, _ = _extrair_D(html)
                erros.extend(problemas_em(Demb, "html.D:"))
            except Exception as e:
                erros.append(f"html.D: {e}")
            visivel = re.sub(r"//.*?$", "", html, flags=re.M)
            visivel = re.sub(r"/\*.*?\*/", "", visivel, flags=re.S)
            if re.search(r"US\$", visivel) or re.search(r"(?<!\{)(?<!\$)\$\d", visivel):
                erros.append("index.html ainda contém US$ ou $ seguido de número")
        if os.path.isfile(META):
            meta = json.load(open(META, encoding="utf-8"))
            erros.extend(problemas_em(meta, "meta.json:"))
        if erros:
            print("REPROVADO — Mercúrio ainda tem dado proibido:")
            for e in erros[:80]:
                print("  -", e)
            if len(erros) > 80:
                print(f"  … +{len(erros)-80} outros")
            return 1
        print("OK — Mercúrio sanitizado (só %).")
        return 0

    if (D.get("meta") or {}).get("sanitizado"):
        Dsan = D
    else:
        Dsan = sanitizar_dados(D)
        gravar_json(ATUAL, Dsan)
    if html:
        html2 = patch_html(html, Dsan)
        with open(HTML, "w", encoding="utf-8") as fh:
            fh.write(html2)
    restos = problemas_em(Dsan, "atual.json:")
    if restos:
        print("AVISO: sanitização deixou restos:")
        for e in restos[:40]:
            print("  -", e)
        return 1
    print("OK — Mercúrio sanitizado em", PAINEL)
    return 0


if __name__ == "__main__":
    sys.exit(main())
