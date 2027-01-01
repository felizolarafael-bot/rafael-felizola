#!/usr/bin/env python3
"""Gera data/performance.json do site a partir do TT Journal (dados oficiais da tastytrade, somente leitura).

  py -3 gerar_performance.py --api     baixa transações + balance-snapshots EOD da API e gera (uso do bot)
  py -3 gerar_performance.py           gera com os arquivos já salvos na pasta TT Journal (tx_raw.json, margem_eod.json)

Método (o mesmo do site):
  numerador   = P&L líquido dos trades fechados (regra do TT Journal: 1 contrato = 1 trade), pela data de fechamento
  denominador = média diária da maintenance-requirement EOD (balance-snapshots) no mesmo período
  mensal = P&L do mês ÷ margem média do mês; no ano = P&L do ano ÷ margem média do ano (não é soma dos meses)
  diário (campo daily, 07/12/2026) = P&L do dia ÷ margem média do mês do dia; a soma dos dias dá o mês (conferido aqui)
Só porcentagens e contagens vão para o site. Nada é estimado: sem dado, não grava.

Credenciais (só com --api), por variável de ambiente: TASTY_CLIENT_SECRET + TASTY_REFRESH_TOKEN (ou TASTY_ACCESS_TOKEN).
Pastas: --journal (padrão <SITE_RAIZ>\\TT Journal) e --site (padrão <SITE_RAIZ>\\My Site); SITE_RAIZ por variável de ambiente.
Fluxo: grava data/performance.new.json → valida (validate_performance.py) → só então troca data/performance.json.
Log: rendimentos.log na pasta TT Journal. Saída: código 0 = OK, 1 = erro (o arquivo do site não muda).
"""
import argparse, calendar, datetime as dt, json, os, runpy, shutil, subprocess, sys, tempfile, time
import urllib.error, urllib.parse, urllib.request

RAIZ = os.environ.get("SITE_RAIZ") or os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))   # 01 Trading (a partir de My Site\scripts)


def pasta_journal(raiz=None):
    """Pasta dos dados da tastytrade. Em 21/12/2026 o Rafael renomeou "TT Journal" para "Mytraderjornal";
    vale a que existir (o nome novo primeiro), para a rotina não parar se mudar de novo para o antigo."""
    raiz = raiz or RAIZ
    for nome in ("Mytraderjornal", "TT Journal"):
        p = os.path.join(raiz, nome)
        if os.path.isdir(p):
            return p
    return os.path.join(raiz, "Mytraderjornal")
CONTA = os.environ.get("TASTY_ACCOUNT", "")   # conta só por variável de ambiente (repositório público)
API = os.environ.get("GEX_API", "https://api.tastyworks.com").rstrip("/")
FUSO = dt.timezone(dt.timedelta(hours=-3))   # America/Fortaleza (sem horário de verão)
MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto",
         "Setembro", "Outubro", "Novembro", "Dezembro"]


# ---------------------------------------------------------------- API (somente leitura)
class Api:
    def __init__(self):
        self.token, self.exp = None, 0.0

    def auth(self):
        if self.token and time.time() < self.exp - 60:
            return self.token
        if os.environ.get("TASTY_ACCESS_TOKEN") and not os.environ.get("TASTY_REFRESH_TOKEN"):
            self.token, self.exp = os.environ["TASTY_ACCESS_TOKEN"], time.time() + 3600
            return self.token
        if not (os.environ.get("TASTY_REFRESH_TOKEN") and os.environ.get("TASTY_CLIENT_SECRET")):
            raise SystemExit("defina TASTY_ACCESS_TOKEN ou TASTY_CLIENT_SECRET + TASTY_REFRESH_TOKEN no ambiente")
        body = {"grant_type": "refresh_token", "refresh_token": os.environ["TASTY_REFRESH_TOKEN"],
                "client_secret": os.environ["TASTY_CLIENT_SECRET"]}
        j = self.req("POST", "/oauth/token", json.dumps(body).encode(), auth=False)
        self.token, self.exp = j["access_token"], time.time() + float(j.get("expires_in", 900))
        return self.token

    def req(self, method, path, data=None, auth=True):
        for tentativa in range(5):
            r = urllib.request.Request(API + path, data=data, method=method)
            r.add_header("User-Agent", "my-site-rendimentos/1.0")
            r.add_header("Accept", "application/json")
            if data is not None:
                r.add_header("Content-Type", "application/json")
            if auth:
                r.add_header("Authorization", "Bearer " + self.auth())
            try:
                with urllib.request.urlopen(r, timeout=60) as resp:
                    return json.loads(resp.read().decode("utf-8"))
            except urllib.error.HTTPError as e:
                if e.code in (429, 500, 502, 503, 504) and tentativa < 4:
                    time.sleep(2 * (tentativa + 1)); continue
                raise RuntimeError(f"API {method} {path.split('?')[0]} → HTTP {e.code}: {e.read().decode('utf-8', 'replace')[:200]}")
            except urllib.error.URLError as e:
                if tentativa < 4:
                    time.sleep(2 * (tentativa + 1)); continue
                raise RuntimeError(f"API sem conexão: {e.reason}")

    def paginado(self, path, params, per_page):
        itens, pagina = [], 0
        while True:
            q = dict(params, **{"per-page": per_page, "page-offset": pagina})
            d = self.req("GET", f"{path}?{urllib.parse.urlencode(q)}")
            lote = (d.get("data") or {}).get("items") or []
            itens += lote
            pag = d.get("pagination") or {}
            total = pag.get("total-pages")
            pagina += 1
            if not lote or (total is not None and pagina >= int(total)) or (total is None and len(lote) < per_page):
                return itens


def baixar(journal):
    api = Api()
    tx = api.paginado(f"/accounts/{CONTA}/transactions", {"sort": "Asc"}, 2000)
    hoje = dt.datetime.now(FUSO).date()
    snaps = api.paginado(f"/accounts/{CONTA}/balance-snapshots",
                         {"time-of-day": "EOD", "start-date": f"{hoje.year - 1}-01-01", "end-date": hoje.isoformat()}, 500)   # SITE-035: também o ano anterior (virada)
    if not tx:
        raise RuntimeError("a API não devolveu transações")
    if not snaps:
        raise RuntimeError("a API não devolveu balance-snapshots EOD")
    baixado = dt.datetime.now(FUSO).replace(microsecond=0).isoformat()
    for nome, itens in (("tx_raw.json", tx), ("margem_eod.json", snaps)):
        tmp = os.path.join(journal, nome + ".tmp")
        with open(tmp, "w", encoding="utf-8") as fh:
            json.dump({"items": itens, "baixado_em": baixado}, fh)
        os.replace(tmp, os.path.join(journal, nome))
    return len(tx), len(snaps)


# ---------------------------------------------------------------- cálculo
def trades_fechados(journal):
    """Roda o journal-rebuild.py do TT Journal (regra oficial) numa pasta temporária e devolve os trades."""
    tmp = tempfile.mkdtemp(prefix="rendimentos-")
    shutil.copy(os.path.join(journal, "tx_raw.json"), tmp)
    os.environ["JOURNAL_DIR"] = tmp
    os.environ["JOURNAL_ROLAGEM"] = "1"   # rolagem = trade novo (26/11/2026)
    saida = sys.stdout
    try:
        sys.stdout = open(os.devnull, "w")
        runpy.run_path(os.environ.get("JOURNAL_REBUILD") or os.path.join(journal, "journal-rebuild.py"), run_name="__main__")
    finally:
        sys.stdout.close(); sys.stdout = saida
    # o journal-rebuild.py grava com a codificação padrão do sistema (no Windows, cp1252): aceitar as duas
    bruto = open(os.path.join(tmp, "diario_pos.json"), "rb").read()
    try:
        texto = bruto.decode("utf-8")
    except UnicodeDecodeError:
        texto = bruto.decode("cp1252")
    return json.loads(texto)["pos"]


# SITE-035 (31/12/2026): na virada, o site segue no ano anterior até o ano novo ter pelo menos 2 fechamentos diários
# (o benchmark precisa de 2 pontos; antes disso, o ano novo ainda não tem o que mostrar). Mesma regra nos três geradores.
MIN_DIAS_ANO_NOVO = 2


def ano_dos_dados(datas):
    """Ano que o site mostra, a partir das datas de fim de dia (AAAA-MM-DD) disponíveis."""
    datas = sorted(d for d in datas if d)
    if not datas:
        return None
    ano = datas[-1][:4]
    anterior = str(int(ano) - 1)
    if sum(1 for d in datas if d[:4] == ano) < MIN_DIAS_ANO_NOVO and any(d[:4] == anterior for d in datas):
        return anterior
    return ano


def ultimo_dia_util(ano, mes):
    d = dt.date(ano, mes, calendar.monthrange(ano, mes)[1])
    while d.weekday() >= 5:
        d -= dt.timedelta(days=1)
    return d


def gerar(journal):
    with open(os.path.join(journal, "margem_eod.json"), encoding="utf-8") as fh:
        snaps = json.load(fh)["items"]
    # corte = até onde AS DUAS fontes cobrem: data da baixada das transações (ou a última transação) e o último snapshot
    with open(os.path.join(journal, "tx_raw.json"), encoding="utf-8") as fh:
        txj = json.load(fh)
    corte_tx = (txj.get("baixado_em") or max(t["executed-at"] for t in txj["items"]))[:10]
    hoje = min(dt.datetime.now(FUSO).date().isoformat(), corte_tx)
    margem = {}
    for s in snaps:
        d = s.get("snapshot-date")
        if s.get("time-of-day") == "EOD" and d and d <= hoje and s.get("maintenance-requirement") is not None:
            margem[d] = float(s["maintenance-requirement"])
    if not margem:
        raise RuntimeError("sem maintenance-requirement EOD no margem_eod.json")
    ano = ano_dos_dados(margem)
    fim = max(d for d in margem if d[:4] == ano)
    ini = f"{ano}-01-01"
    pos = [p for p in trades_fechados(journal) if ini <= p["fechamento"] <= fim]

    def media(a, b):
        v = [m for d, m in margem.items() if a <= d <= b]
        return sum(v) / len(v) if v else None

    def pct(pnl, base, rotulo):
        if base is None or base <= 0:
            if abs(pnl) < 1e-9:
                return 0.0
            raise RuntimeError(f"{rotulo}: há resultado mas a margem média é zero/ausente")
        return round(100 * pnl / base, 2)

    mensal, diario = [], []
    for m in range(1, int(fim[5:7]) + 1):
        chave = f"{ano}-{m:02d}"
        linhas = [p for p in pos if p["fechamento"][:7] == chave]
        pnl = sum(p["exato"] for p in linhas)
        a, b = f"{chave}-01", min(f"{chave}-31", fim)
        mensal.append({"month": chave, "return_on_margin_pct": pct(pnl, media(a, b), chave) if linhas else 0.0,
                       "closed_trades": len(linhas)})
        # Calendário de resultados (TAREFA 07/12/2026): P&L fechado do dia (data de fechamento, a mesma "closed" do
        # trades-fechados.json) ÷ margem média do MÊS daquele dia, a mesma media(a, b) do mensal. A soma dos dias dá o mês.
        # Pernas fechadas de ativos ainda abertos ("parciais") não entram, como no retorno sobre margem.
        por_dia = {}
        for p in linhas:
            por_dia.setdefault(p["fechamento"], []).append(p)
        dias = [{"date": dia, "return_on_margin_pct": pct(sum(p["exato"] for p in por_dia[dia]), media(a, b), dia),
                 "closed_trades": len(por_dia[dia])} for dia in sorted(por_dia)]
        # Conferência obrigatória: soma dos dias = mês (tolerância de 0,02 ponto, arredondamento); trades iguais
        soma = round(sum(x["return_on_margin_pct"] for x in dias), 2)
        if abs(soma - mensal[-1]["return_on_margin_pct"]) > 0.02 + 1e-9:
            raise RuntimeError(f"{chave}: soma dos dias ({soma}) difere do mês ({mensal[-1]['return_on_margin_pct']}) em mais de 0,02 ponto")
        if sum(x["closed_trades"] for x in dias) != len(linhas):
            raise RuntimeError(f"{chave}: trades dos dias ({sum(x['closed_trades'] for x in dias)}) diferem do mês ({len(linhas)})")
        diario += dias

    n = len(pos)
    ganhos = sum(1 for p in pos if p["exato"] > 0)
    # critério de Kelly dos trades fechados do ano: f = acerto − (1 − acerto) ÷ payoff (payoff = ganho médio ÷ perda média)
    vw = [p["exato"] for p in pos if p["exato"] > 0]
    vl = [-p["exato"] for p in pos if p["exato"] <= 0]
    kelly = None
    if vw and vl:
        acerto = len(vw) / n
        payoff = (sum(vw) / len(vw)) / (sum(vl) / len(vl))
        kelly = acerto - (1 - acerto) / payoff
    fim_d = dt.date.fromisoformat(fim)
    notas = []
    if fim_d < ultimo_dia_util(fim_d.year, fim_d.month):
        notas.append(f"{MESES[fim_d.month - 1]} está parcial.")
    notas += ["Win rate = trades fechados com P&L positivo ÷ total de trades fechados.",
              "Resultados passados não garantem resultados futuros."]
    return {
        "account_label": "Conta pessoal",
        "scope": f"Resultado dos trades fechados em {ano}, do início do ano até o último pregão. Só porcentagens. "
                 "Depósitos e saques não entram. Nenhum valor em dólar, saldo ou tamanho de posição.",
        "period": {"start": ini, "end": fim, "margin_data_through": fim},
        "ytd_return_on_margin_pct": pct(sum(p["exato"] for p in pos), media(ini, fim), "ano"),
        "ytd_closed_trades": n,
        "ytd_win_rate_pct": round(100 * ganhos / n, 2) if n else 0.0,
        "ytd_kelly_pct": round(100 * kelly, 2) if kelly is not None else None,
        "ytd_payoff": round(payoff, 3) if kelly is not None else None,
        "method": {
            "name": "P&L fechado sobre margem utilizada",
            "numerator": "Soma do P&L líquido dos trades fechados no período, pela data de fechamento, já com comissões e taxas. "
                         "Calculado pelo TT Journal (1 trade = ciclo completo no ativo; cada rolagem fecha um trade e abre outro) a partir das "
                         "transações oficiais da conta.",
            "denominator": "Média diária da maintenance-requirement oficial de fim de dia (balance-snapshots EOD oficiais) no mesmo período.",
            "monthly": "P&L fechado do mês ÷ margem média diária do mês.",
            "daily": "P&L fechado do dia ÷ margem média diária do mês. A soma dos dias dá o mês.",
            "ytd": "P&L fechado do ano ÷ margem média diária do ano. Não é soma nem produto dos meses.",
            "excluded": "Depósitos, saques e variação de posições ainda abertas.",
            "kelly": "Critério de Kelly = acerto − (1 − acerto) ÷ payoff, com payoff = ganho médio ÷ perda média dos trades fechados do ano. "
                     "Lido como fração da margem média utilizada que pode ser arriscada por trade.",
        },
        "monthly": mensal,
        "daily": diario,
        "notes": notas,
        "closed_trades": None,
        "closed_trades_note": "Lista de operações não incluída; o site mostra só o rendimento do ano.",
        "last_updated": dt.datetime.now(FUSO).replace(microsecond=0).isoformat(),
        "timezone": "America/Fortaleza",
    }


# ---------------------------------------------------------------- entrega ao site
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--api", action="store_true", help="baixar transações e snapshots da tastytrade antes de gerar")
    ap.add_argument("--journal", default=pasta_journal())
    ap.add_argument("--site", default=os.path.join(RAIZ, "My Site"))
    a = ap.parse_args()
    log = os.path.join(a.journal, "rendimentos.log")

    def registrar(msg):
        # BOM no início: o PowerShell do Windows (Get-Content) passa a mostrar os acentos certos
        antigo = open(log, "rb").read() if os.path.exists(log) else b""
        if not antigo.startswith(b"\xef\xbb\xbf"):
            with open(log, "wb") as fh:
                fh.write(b"\xef\xbb\xbf" + antigo)
        with open(log, "a", encoding="utf-8") as fh:
            fh.write(f"{dt.datetime.now(FUSO):%Y-%m-%d %H:%M}  {msg}\n")
        print(msg)

    novo = os.path.join(a.site, "data", "performance.new.json")
    try:
        if a.api:
            ntx, nsn = baixar(a.journal)
        d = gerar(a.journal)
        os.makedirs(os.path.dirname(novo), exist_ok=True)
        with open(novo, "w", encoding="utf-8") as fh:
            json.dump(d, fh, ensure_ascii=False, indent=1)
        val = os.path.join(os.path.dirname(os.path.abspath(__file__)), "validate_performance.py")
        r = subprocess.run([sys.executable, val, novo], capture_output=True, text=True, encoding="utf-8", errors="replace",
                           env=dict(os.environ, PYTHONIOENCODING="utf-8"))
        if r.returncode != 0:
            raise RuntimeError("validação recusou: " + " | ".join(l for l in r.stdout.splitlines() if l.startswith("ERRO")))
        os.replace(novo, os.path.join(a.site, "data", "performance.json"))
        registrar(f"OK  {'api' if a.api else 'arquivos'}  até {d['period']['end']} · ano {d['ytd_return_on_margin_pct']}% · "
                  f"{d['ytd_closed_trades']} trades · acerto {d['ytd_win_rate_pct']}%")
    except BaseException as e:
        if os.path.exists(novo):
            os.remove(novo)
        registrar(f"ERRO  {type(e).__name__}: {e}")
        sys.exit(1)


if __name__ == "__main__":
    main()
