#!/usr/bin/env python3
"""Valida data/performance.json antes de publicar.

Uso:  python3 scripts/validate_performance.py [caminho]   (padrão: data/performance.json)
Saída: código 0 = OK; código 1 = erro (não publicar).

Checa as regras do site: só porcentagens e contagens, nada em dólar/saldo/posição,
campos que o site lê presentes e coerentes entre si.
"""
import json
import re
import sys
from datetime import datetime

PATH = sys.argv[1] if len(sys.argv) > 1 else "data/performance.json"
errors, warnings = [], []


def err(msg):
    errors.append(msg)


def is_num(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool)


try:
    with open(PATH, encoding="utf-8") as f:
        raw = f.read()
    d = json.loads(raw)
except Exception as e:  # arquivo ausente ou JSON inválido
    print(f"ERRO: não foi possível ler {PATH}: {e}")
    sys.exit(1)

# 1) Proibido: valores monetários, saldo, tamanho de posição
FORBIDDEN_KEYS = re.compile(
    r"(usd|dollar|dolar|balance|saldo|net_?liq|equity|cash|amount|valor|pnl_abs|"
    r"position_size|quantity|qty|contracts|notional|buying_power)", re.I)


def walk(obj, path="$"):
    if isinstance(obj, dict):
        for k, v in obj.items():
            if FORBIDDEN_KEYS.search(k):
                err(f"campo proibido (valor monetário/saldo/posição): {path}.{k}")
            walk(v, f"{path}.{k}")
    elif isinstance(obj, list):
        for i, v in enumerate(obj):
            walk(v, f"{path}[{i}]")
    elif isinstance(obj, str) and re.search(r"(US)?\$\s?\d", obj):
        err(f"texto com valor em dólar: {path} = {obj[:60]!r}")


walk(d)

# 2) Campos que o site lê
for k in ("ytd_return_on_margin_pct", "ytd_closed_trades", "ytd_win_rate_pct"):
    if not is_num(d.get(k)):
        err(f"campo obrigatório ausente ou não numérico: {k}")

period = d.get("period") or {}
for k in ("start", "end"):
    try:
        datetime.strptime(str(period.get(k, ""))[:10], "%Y-%m-%d")
    except ValueError:
        err(f"period.{k} ausente ou fora do formato AAAA-MM-DD")

monthly = d.get("monthly")
if not isinstance(monthly, list) or not monthly:
    err("monthly ausente ou vazio")
    monthly = []

seen = set()
for i, m in enumerate(monthly):
    mo = str(m.get("month", ""))
    if not re.fullmatch(r"\d{4}-(0[1-9]|1[0-2])", mo):
        err(f"monthly[{i}].month inválido: {mo!r}")
    if mo in seen:
        err(f"mês repetido: {mo}")
    seen.add(mo)
    if not is_num(m.get("return_on_margin_pct")):
        err(f"monthly[{i}].return_on_margin_pct não numérico")
    ct = m.get("closed_trades")
    if not (isinstance(ct, int) and not isinstance(ct, bool) and ct >= 0):
        err(f"monthly[{i}].closed_trades deve ser inteiro >= 0")
    elif ct == 0 and is_num(m.get("return_on_margin_pct")) and m["return_on_margin_pct"] != 0:
        err(f"{mo}: 0 trades fechados mas rendimento diferente de 0")

if [m.get("month") for m in monthly] != sorted(m.get("month") for m in monthly):
    err("monthly fora de ordem cronológica")

# 2b) Calendário de resultados (campo daily, 07/12/2026): só data, % e quantidade de trades; nada em dólar.
#     Cada dia = P&L fechado do dia ÷ margem média do mês; a soma dos dias de cada mês dá o monthly (±0,02 ponto).
DAILY_KEYS = {"date", "return_on_margin_pct", "closed_trades"}
daily = d.get("daily")
if daily is None:
    warnings.append("daily ausente (calendário de resultados não aparece no site)")
elif not isinstance(daily, list):
    err("daily deve ser uma lista")
else:
    seen_d, prev = set(), ""
    soma, trades_d = {}, {}
    for i, x in enumerate(daily):
        if not isinstance(x, dict):
            err(f"daily[{i}] não é objeto"); continue
        extra = set(x) - DAILY_KEYS
        if extra:
            err(f"daily[{i}] com campo não permitido (só date, return_on_margin_pct, closed_trades): {sorted(extra)}")
        ds = str(x.get("date", ""))
        try:
            datetime.strptime(ds, "%Y-%m-%d")
        except ValueError:
            err(f"daily[{i}].date inválida: {ds!r}"); continue
        if ds in seen_d:
            err(f"daily: dia repetido {ds}")
        if ds < prev:
            err("daily fora de ordem cronológica")
        seen_d.add(ds); prev = ds
        if period.get("start") and period.get("end") and not (str(period["start"])[:10] <= ds <= str(period["end"])[:10]):
            err(f"daily[{i}].date fora do período: {ds}")
        v = x.get("return_on_margin_pct")
        if not is_num(v):
            err(f"daily[{i}].return_on_margin_pct não numérico")
        elif round(v, 2) != v:
            err(f"daily[{i}].return_on_margin_pct com mais de 2 casas: {v}")
        ct = x.get("closed_trades")
        if not (isinstance(ct, int) and not isinstance(ct, bool) and ct >= 1):
            err(f"daily[{i}].closed_trades deve ser inteiro >= 1")
        if is_num(v) and isinstance(ct, int):
            soma[ds[:7]] = soma.get(ds[:7], 0.0) + v
            trades_d[ds[:7]] = trades_d.get(ds[:7], 0) + ct
    for m in monthly:
        mo, mv, mc = m.get("month"), m.get("return_on_margin_pct"), m.get("closed_trades")
        if not is_num(mv):
            continue
        s_ = round(soma.get(mo, 0.0), 2)
        if abs(s_ - mv) > 0.02 + 1e-9:
            err(f"{mo}: soma dos dias ({s_}) difere do mês ({mv}) em mais de 0,02 ponto")
        if isinstance(mc, int) and trades_d.get(mo, 0) != mc:
            err(f"{mo}: trades dos dias ({trades_d.get(mo, 0)}) diferem do mês ({mc})")
    for mo in soma:
        if mo not in seen:
            err(f"daily tem dias de {mo}, mês ausente em monthly")

# 3) Coerência
if is_num(d.get("ytd_closed_trades")) and monthly:
    total = sum(m.get("closed_trades", 0) for m in monthly if isinstance(m.get("closed_trades"), int))
    if total != d["ytd_closed_trades"]:
        err(f"soma dos trades mensais ({total}) difere de ytd_closed_trades ({d['ytd_closed_trades']})")

wr = d.get("ytd_win_rate_pct")
if is_num(wr) and not 0 <= wr <= 100:
    err(f"ytd_win_rate_pct fora de 0–100: {wr}")

if monthly and period.get("end") and str(period["end"])[:7] != monthly[-1].get("month"):
    warnings.append("último mês de monthly diferente do mês de period.end")

try:
    datetime.fromisoformat(str(d.get("last_updated")))
except ValueError:
    err("last_updated ausente ou fora do formato ISO 8601")

for w in warnings:
    print("AVISO:", w)
if errors:
    for e in errors:
        print("ERRO:", e)
    print(f"\n{len(errors)} erro(s). NÃO publicar.")
    sys.exit(1)
print(f"OK: {PATH} válido — {len(monthly)} meses, {d['ytd_closed_trades']} trades, "
      f"acumulado {d['ytd_return_on_margin_pct']}%, atualizado {d['last_updated']}.")
