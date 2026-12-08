"""Reconstroi o diario por ATIVO (regra do Rafael de 16/10, aprovada em 06/11/2026 t81u):
1 trade = cada entrada e saida completa num ativo subjacente, independente do tamanho ou do numero de contratos.
O trade abre quando o ativo passa a ter alguma posicao e fecha quando todas as pernas (simbolos) daquele ativo voltam a zero.
Regras herdadas do diario.py de 30/09: resultado = soma dos net-value; resultado <= 0 = perda; T-bills fora; so Trade e
Receive Deliver (vencimento zera a perna com valor 0); splits/symbol change transferem a posicao sem caixa;
Cash Settled soma caixa sem mexer na quantidade. Estorno de 27/07/2026: Administrative Transfer e a ordem original anulada saem.
Pernas ja fechadas de ativos ainda abertos ficam em 'parciais' (caixa realizado, sem contar trade).
Rolagem = trade novo (pedido do Rafael em 26/11/2026), so quando JOURNAL_ROLAGEM=1 (os geradores do site ligam):
uma ordem que fecha e abre pernas do mesmo ativo encerra o trade nas pernas que fechou e abre um trade novo com as
pernas que abriu (as pernas que nao foram mexidas seguem no trade novo). Sem a variavel, a regra de 16/10 fica igual."""
import os
BASE = os.environ.get('JOURNAL_DIR', os.path.dirname(os.path.abspath(__file__)))

import json, csv, collections
RAW = json.load(open(os.path.join(BASE, 'tx_raw.json')))['items']
ROLAGEM = os.environ.get('JOURNAL_ROLAGEM') == '1'

def und_of(t): return t.get('underlying-symbol') or ((t.get('symbol') or '').split() or [''])[0]
ROLL = set()   # (order-id, ativo) de ordens que fecham e abrem pernas do mesmo ativo
if ROLAGEM:
    _k = collections.defaultdict(set)
    for t in RAW:
        if t.get('transaction-type') == 'Trade' and t.get('order-id'):
            a = t.get('action') or ''
            _k[(t['order-id'], und_of(t))].add('C' if 'to Close' in a else ('O' if 'to Open' in a else '?'))
    ROLL = {k for k, v in _k.items() if {'C', 'O'} <= v}
def roll_key(t):
    if not ROLAGEM or not t.get('order-id'): return None
    k = (t.get('order-id'), und_of(t))
    return k if k in ROLL else None
def ordem(t):
    # dentro de uma rolagem, as pernas que fecham vem antes das que abrem
    r = 1 if roll_key(t) and 'to Open' in (t.get('action') or '') else 0
    return (t['executed-at'], r, t['id'])

def sv(t):
    v = float(t.get('net-value') or 0); e = t.get('net-value-effect')
    return v if e == 'Credit' else (-v if e == 'Debit' else 0)

drop = set()
for a in [x for x in RAW if x['transaction-type'] == 'Administrative Transfer']:
    m = [x for x in RAW if x['transaction-type'] == 'Trade' and x.get('order-id') == a.get('order-id') and x['symbol'] == a['symbol'] and x['id'] not in drop]
    drop |= {a['id'], m[0]['id']}
ESTORNO_SYMS = {x['symbol'] for x in RAW if x['transaction-type'] == 'Administrative Transfer'}

def tipo_perna(sy, inst, q0):
    p = sy.split()
    if inst == 'Equity': return 'A\u00c7\u00c3O ' + ('V' if q0 < 0 else 'C')
    return (p[-1][6] if len(p) > 1 and len(p[-1]) > 6 else '?') + ('V' if q0 < 0 else 'C')

st = {}      # por simbolo: q, c (caixa ainda nao atribuido), d, q0, inst, u
und = {}     # por ativo: c (caixa das pernas ja fechadas), d, opened_at, legs(set simbolos usados), tipos(set), syms abertos(set)
pos = []; pend = None
def get_und(u, t):
    g = und.get(u)
    if g is None: g = und[u] = {'c': 0.0, 'd': t['executed-at'][:10], 'opened_at': t['executed-at'], 'legs': set(), 'tipos': set(), 'open': set(), 'start': {}}
    return g
def registrar(u, g, legs, t, rolagem=False):
    tps = g['tipos']
    tp = next(iter(tps)) if len(tps) == 1 else 'MULTI'
    ev = ''
    if legs & ESTORNO_SYMS and t['executed-at'][:10] >= '2026-09-01': ev = 'estorno-jul26'
    if 'NKLAQ' in legs: ev = 'baixa-falencia'
    nl = len(legs)
    simb = (' '.join(next(iter(legs)).split())) if nl == 1 else f"{u} ({nl} pernas)"
    insts = {'Equity' if ' ' not in l.strip() else 'Equity Option' for l in legs}
    pos.append(dict(fechamento=t['executed-at'][:10], abertura=g['d'], simbolo=simb, ativo=u, tipo=tp,
                    instrumento=next(iter(insts)) if len(insts) == 1 else 'Misto', pernas=nl,
                    resultado=round(g['c'], 2), exato=g['c'], evento=ev, closed_at=t['executed-at'],
                    legs=sorted(legs), opened_at=g['opened_at'], rolagem=rolagem,
                    leg_start={l: g['start'].get(l) for l in sorted(legs)}))
for t in sorted(RAW, key=ordem):
    if t['id'] in drop: continue
    if t.get('instrument-type') in ('Fixed Income Security', 'Bond') or t.get('transaction-type') not in ('Trade', 'Receive Deliver'): continue
    sy = t['symbol']; sub = t['transaction-sub-type']; a = t.get('action') or ''; q = float(t.get('quantity') or 0)
    u_tx = t.get('underlying-symbol') or sy.split()[0]
    if sub in ('Reverse Split', 'Symbol Change'):
        if a.startswith('Sell'):
            pend = st.pop(sy, None)
            if pend: und[pend['u']]['open'].discard(sy)
        elif pend:
            pend['q'] = q if pend['q'] > 0 else -q
            ou = pend['u']; g_old = und[ou]
            if ou != u_tx and not g_old['open']:
                g = und.pop(ou); und[u_tx] = g if u_tx not in und else und[u_tx]
                if und[u_tx] is not g: und[u_tx]['c'] += g['c']; und[u_tx]['legs'] |= g['legs']; und[u_tx]['tipos'] |= g['tipos']
            pend['u'] = u_tx if ou != u_tx and not g_old['open'] else ou
            st[sy] = pend; und[pend['u']]['open'].add(sy); und[pend['u']]['legs'].add(sy); pend = None
        continue
    rk = roll_key(t)
    if rk and 'to Open' in a and u_tx in und and und[u_tx].get('roll') == rk:
        # rolagem: encerra o trade nas pernas ja fechadas e comeca um trade novo com as pernas que seguem abertas
        g0 = und[u_tx]; fechadas = g0['legs'] - g0['open']
        if fechadas:
            registrar(u_tx, g0, fechadas, t, rolagem=True)
            und[u_tx] = {'c': 0.0, 'd': t['executed-at'][:10], 'opened_at': t['executed-at'], 'legs': set(g0['open']),
                         'tipos': set(), 'open': set(g0['open']), 'start': {l: g0['start'].get(l) for l in g0['open']}}
        else:
            g0['roll'] = None
    s = st.get(sy)
    if s is None:
        s = st[sy] = {'q': 0.0, 'c': 0.0, 'd': t['executed-at'][:10], 'q0': 0.0, 'inst': t['instrument-type'], 'u': u_tx}
        g = get_und(u_tx, t); g['open'].add(sy); g['legs'].add(sy); g['start'].setdefault(sy, t['executed-at'])
    g = und[s['u']]
    if rk and 'to Close' in a: g['roll'] = rk
    s['c'] += sv(t)
    if sub.startswith('Cash Settled'): continue
    if not a: s['q'] = 0
    elif 'Buy' in a: s['q'] += q
    else: s['q'] -= q
    if s['q0'] == 0: s['q0'] = s['q']
    if abs(s['q']) < 1e-6:
        g['c'] += s['c']; g['tipos'].add(tipo_perna(sy, s['inst'], s['q0'])); g['open'].discard(sy); del st[sy]
        if not g['open']:
            u = s['u']
            registrar(u, g, g['legs'], t, rolagem=bool(rk and 'to Close' in a))
            del und[u]

parciais = {u: dict(c=round(g['c'], 3), d=g['d'], pernas_fechadas=len(g['legs']) - len(g['open'])) for u, g in und.items() if g['open']}
json.dump(dict(pos=pos, abertos={k: dict(q=v['q'], c=round(v['c'], 3), d=v['d']) for k, v in st.items()}, parciais=parciais,
               unidade='ativo (regra 16/10)' + (' + rolagem = trade novo' if ROLAGEM else '')),
          open(os.path.join(BASE, 'diario_pos.json'), 'w'), ensure_ascii=False, indent=1)

def met(r):
    w = [a for a in r if a > 0]; l = [-a for a in r if a <= 0]; n = len(r); W = len(w) / n
    g = sum(w) / len(w) if w else 0; pe = sum(l) / len(l) if l else 0
    c = pk = dd = 0
    for a in r: c += a; pk = max(pk, c); dd = min(dd, c - pk)
    b = g / pe if pe else float('inf'); K = W - (1 - W) / b if pe and g else (1.0 if not l else -1.0)
    return dict(n=n, g=len(w), p=len(l), W=round(W * 100, 2), res=round(sum(r), 2), gm=round(g, 2), pm=round(pe, 2), payoff=round(b, 3),
                pf=round(sum(w) / sum(l), 3) if l else None, exp=round(sum(r) / n, 2), expR=round(sum(r) / n / pe, 3) if pe else None, dd=round(dd, 2), K=round(K * 100, 2))
print('unidade: ativo (regra 16/10)' + (' + rolagem = trade novo' if ROLAGEM else ''))
print('linhas', len(pos), 'todos:', met([p['resultado'] for p in pos]))
for y in ('2023', '2025', '2026'):
    r = [p['resultado'] for p in pos if p['fechamento'][:4] == y]
    if r: m = met(r); print(y, m['n'], m['res'])
print('eventos', collections.Counter(p['evento'] for p in pos))
print('abertos', {k: (v['q'], round(v['c'], 2)) for k, v in st.items()})
print('parciais', parciais)
print('CONFERENCIA fechados+abertos+parciais =', round(sum(p['exato'] for p in pos) + sum(v['c'] for v in st.values()) + sum(v['c'] for v in parciais.values()), 2))
