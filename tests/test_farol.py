"""Farol: leitura das respostas do Yahoo e do FRED e conferência do farol.json. Dados fictícios."""
import json, os, sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "scripts"))
import gerar_farol as gf

DIA = 86400
T0 = 1797811200  # 21/12/2026 00:00 UTC


def yahoo(n=40, ultimo=110.0):
    ts = [T0 - (n - 1 - i) * DIA for i in range(n)]
    c = [100.0] * (n - 1) + [ultimo]
    return json.dumps({"chart": {"result": [{"meta": {"regularMarketPrice": ultimo, "regularMarketTime": ts[-1] + 3600, "gmtoffset": 0},
                                             "timestamp": ts, "indicators": {"quote": [{"close": c}]}}]}}).encode()


def test_cotacao_dia_e_mes():
    q = gf.cotacao(yahoo())
    assert q["last"] == 110.0 and round(q["chg"], 4) == 10.0 and round(q["m1"], 4) == 10.0


def test_cotacao_curta_recusada():
    try:
        gf.cotacao(yahoo(n=5)); assert False
    except ValueError:
        pass


def test_serie_fred_pula_vazios_e_converte_unidade():
    csv = b"observation_date,WDTGAL\n2026-11-25,900000\n2026-12-02,.\n2026-12-09,910000\n2026-12-16,920000\n"
    s = gf.serie(csv, 1e6)
    assert s["c"] == [9e11, 9.1e11, 9.2e11] and len(s["t"]) == 3


def test_ids_passam_na_conferencia_do_site():
    assert not any(gf.CHAVE_PROIBIDA.search(k) for k in gf.YAHOO)
    d = {"quotes": {k: {"last": 1.0, "chg": 0.1, "ts": T0, "m1": 1.0} for k in gf.YAHOO},
         "series": {k: {"t": [T0], "c": [1.0]} for k in gf.FRED}}
    assert gf.conferir(d) == []
    d["quotes"]["saldo"] = {"last": 1.0}
    assert gf.conferir(d)


def test_farol_json_do_site_e_valido():
    with open(os.path.join(os.path.dirname(__file__), "..", "data", "farol.json"), encoding="utf-8") as fh:
        d = json.load(fh)
    assert gf.conferir(d) == []


def test_juntar_fica_com_o_mais_recente():
    a = {"quotes": {"es": {"last": 1}}, "quotes_at": {"es": "2026-12-23T10:00:00+00:00"},
         "series": {"ICSA": {"t": [1], "c": [1]}}, "series_at": {"ICSA": "2026-12-01T00:00:00+00:00"}}
    b = {"quotes": {"es": {"last": 2}}, "quotes_at": {"es": "2026-12-22T10:00:00+00:00"},
         "series": {"ICSA": {"t": [2], "c": [2]}}, "series_at": {"ICSA": "2026-12-23T07:30:00-03:00"}}
    j = gf.juntar(a, b)
    assert j["quotes"]["es"]["last"] == 1 and j["series"]["ICSA"]["c"] == [2]


# --- fontes oficiais (SITE-021). Formatos das respostas públicas do BLS, Fed de NY e Tesouro; números fictícios.
import datetime as dt


def test_bls_mensal_pula_media_anual_e_mes_vazio():
    dados = [{"year": str(2026 - (i // 12)), "period": "M%02d" % (12 - i % 12), "value": str(300 + i)} for i in range(24)]
    dados.insert(0, {"year": "2026", "period": "M13", "value": "999"})
    dados.append({"year": "2024", "period": "M12", "value": "-"})
    s = gf.bls(json.dumps({"status": "REQUEST_SUCCEEDED", "Results": {"series": [{"data": dados}]}}).encode())
    assert len(s["c"]) == 24 and 999 not in s["c"]
    assert s["t"] == sorted(s["t"])
    assert dt.datetime.fromtimestamp(s["t"][-1], dt.timezone.utc).strftime("%Y-%m-%d") == "2026-12-01"


def test_bls_erro():
    try:
        gf.bls(json.dumps({"status": "REQUEST_NOT_PROCESSED"}).encode()); assert False
    except ValueError:
        pass


def test_nyfed_taxa():
    j = {"refRates": [{"effectiveDate": "2026-12-%02d" % d, "percentRate": 3.6 + d / 100} for d in (22, 21, 18, 17)]}
    s = gf.nyfed_taxa(json.dumps(j).encode(), 3)
    assert s["c"] == [3.78, 3.81, 3.82]


def test_nyfed_repo_soma_overnight_por_dia():
    ops = [{"operationDate": "2026-12-22", "operationType": "Repo", "term": "Overnight", "totalAmtAccepted": 2e9},
           {"operationDate": "2026-12-22", "operationType": "Repo", "term": "Overnight", "totalAmtAccepted": 3e9},
           {"operationDate": "2026-12-22", "operationType": "Repo", "term": "Term", "totalAmtAccepted": 9e9},
           {"operationDate": "2026-12-21", "operationType": "Repo", "term": "Overnight", "totalAmtAccepted": 0}]
    s = gf.nyfed_repo(json.dumps({"repo": {"operations": ops}}).encode())
    assert s["c"] == [0, 5e9]


def test_tga_quartas_em_dolares():
    linhas = []
    d = dt.date(2026, 10, 1)
    while d <= dt.date(2026, 12, 22):
        if d.weekday() < 5:
            linhas.append({"record_date": d.isoformat(), "account_type": "Treasury General Account (TGA) Closing Balance",
                           "open_today_bal": str(800000 + d.toordinal() % 100), "close_today_bal": "null"})
            linhas.append({"record_date": d.isoformat(), "account_type": "Treasury General Account (TGA) Opening Balance",
                           "open_today_bal": "1", "close_today_bal": "null"})
        d += dt.timedelta(days=1)
    s = gf.tga(json.dumps({"data": linhas}).encode())
    dias = [dt.datetime.fromtimestamp(t, dt.timezone.utc).date() for t in s["t"]]
    assert all(x.weekday() == 2 for x in dias[:-1])           # quartas (a última semana pode estar no meio)
    assert dias[-1] == dt.date(2026, 12, 22)
    assert min(s["c"]) > 7e11                                  # milhões -> dólares; linha de abertura ignorada


def test_implicita_10a_do_csv_do_tesouro():
    nom = gf.tesouro_10a(b'Date,"1 Mo","10 Yr","30 Yr"\n12/22/2026,3.6,4.20,4.8\n12/19/2026,3.6,4.10,4.7\n')
    real = gf.tesouro_10a(b'\xef\xbb\xbfDate,"5 YR","10 YR"\n12/22/2026,1.5,1.90\n12/18/2026,1.4,1.80\n')
    try:
        gf.implicita_10a(nom, real)
        assert False, "um dia só em comum: série curta"
    except ValueError:
        pass
    nom.update({dt.date(2026, 12, d): 4.0 for d in (15, 16)}); real.update({dt.date(2026, 12, d): 1.7 for d in (15, 16)})
    s = gf.implicita_10a(nom, real)
    assert s["c"] == [2.3, 2.3, 2.3]


def test_gerar_usa_oficial_e_marca_fonte(monkeypatch):
    monkeypatch.setattr(gf, "baixar", lambda url: (_ for _ in ()).throw(OSError("sem rede")))
    monkeypatch.setattr(gf, "oficiais", lambda agora: ({"SOFR": {"t": [1, 2, 3], "c": [3.6, 3.6, 3.7]}}, []))
    d, falhas = gf.gerar({"series": {"SOFR": {"t": [1], "c": [1]}}}, fred=False)
    assert d["series"]["SOFR"]["c"][-1] == 3.7 and d["series_src"]["SOFR"] == "Fed de NY"
    assert "Fed de NY" in d["sources"]["series"]


def test_juntar_leva_a_fonte():
    a = {"series": {"SOFR": {"t": [1], "c": [1]}}, "series_at": {"SOFR": "2026-12-22T10:00:00+00:00"}, "series_src": {"SOFR": "FRED"}}
    b = {"series": {"SOFR": {"t": [2], "c": [2]}}, "series_at": {"SOFR": "2026-12-23T10:00:00+00:00"}, "series_src": {"SOFR": "Fed de NY"}}
    assert gf.juntar(a, b)["series_src"]["SOFR"] == "Fed de NY"


# --- SITE-028: produção industrial (G.17) e M2 (H.6) direto do Fed. Formatos dos arquivos públicos; números fictícios.
import io, zipfile


def test_fed_ip_le_total_index_sa():
    linhas = ['"B50001: Total index"']
    for a in (2024, 2025, 2026):
        vals = ["%.4f" % (100 + a - 2024 + m / 100) for m in range(12)]
        if a == 2026:
            vals[11] = ""   # dezembro ainda não saiu
        linhas.append('"B50001"        %d       ' % a + "    ".join(vals))
    linhas.append('"B51000"        2026       1.0    2.0')
    s = gf.fed_ip("\r\n".join(linhas).encode("latin1"))
    assert len(s["c"]) == 35 and s["c"][-1] == 102.1
    assert dt.datetime.fromtimestamp(s["t"][-1], dt.timezone.utc).strftime("%Y-%m-%d") == "2026-11-01"


def _zip_h6(series_xml):
    b = io.BytesIO()
    with zipfile.ZipFile(b, "w") as z:
        z.writestr("H6_data.xml", "<frb:DataSet id=\"H6_M2\">" + series_xml + "</frb:DataSet>")
    return b.getvalue()


def test_fed_m2_le_serie_mensal_sa():
    obs = "".join('<frb:Obs OBS_STATUS="A" OBS_VALUE="%d" TIME_PERIOD="%s" />' % (22000 + i, "%d-%02d-01" % (2025 + (i // 12), i % 12 + 1)) for i in range(23))
    nsa = '<kf:Series ADJUSTED="NSA" FREQ="129" SERIES_NAME="M2_N.M">' + obs.replace('"A" OBS_VALUE="2', '"A" OBS_VALUE="9') + "</kf:Series>"
    sa = '<kf:Series ADJUSTED="SA" FREQ="129" SERIES_NAME="M2.M">' + obs + '<frb:Obs OBS_STATUS="ND" OBS_VALUE="-9999" TIME_PERIOD="2026-12-01" /></kf:Series>'
    s = gf.fed_m2(_zip_h6(nsa + sa))
    assert len(s["c"]) == 23 and s["c"][-1] == 22022
    assert dt.datetime.fromtimestamp(s["t"][-1], dt.timezone.utc).strftime("%Y-%m-%d") == "2026-11-01"


def test_fed_m2_sem_serie_falha():
    try:
        gf.fed_m2(_zip_h6('<kf:Series SERIES_NAME="M1.M"></kf:Series>')); assert False
    except ValueError:
        pass


# --- SITE-029: API oficial do FRED (chave gratuita em FRED_API_KEY) para o que as fontes oficiais não cobrem (seguro-desemprego).
def test_serie_api_do_fred():
    j = {"observations": [{"date": "2026-12-%02d" % d, "value": v} for d, v in ((5, "200000"), (12, "."), (19, "210000"), (26, "205000"))]}
    s = gf.serie_api(json.dumps(j).encode())
    assert s["c"] == [200000, 210000, 205000]


def test_gerar_usa_api_do_fred_com_chave_e_nao_vaza(monkeypatch):
    urls = []
    def falso(url):
        urls.append(url)
        if "api.stlouisfed.org" in url:
            return json.dumps({"observations": [{"date": "2026-12-%02d" % d, "value": "2%d0000" % d} for d in (5, 12, 19, 26)]}).encode()
        raise OSError("sem rede")
    monkeypatch.setattr(gf, "baixar", falso)
    monkeypatch.setattr(gf, "oficiais", lambda agora: ({k: {"t": [1, 2, 3], "c": [1, 2, 3]} for k in gf.FRED if k != "ICSA"}, []))
    monkeypatch.setenv("FRED_API_KEY", "chave-secreta-123")
    d, falhas = gf.gerar({}, fred=False)
    assert d["series"]["ICSA"]["c"][-1] == 2260000 and d["series_src"]["ICSA"] == "FRED"
    assert any("series_id=ICSA" in u for u in urls) and not any("fredgraph" in u for u in urls)
    assert "chave-secreta-123" not in json.dumps(d) + " ".join(falhas)


def test_sem_chave_e_sem_fred_nao_busca(monkeypatch):
    urls = []
    monkeypatch.setattr(gf, "baixar", lambda url: urls.append(url) or (_ for _ in ()).throw(OSError("sem rede")))
    monkeypatch.setattr(gf, "oficiais", lambda agora: ({}, []))
    monkeypatch.delenv("FRED_API_KEY", raising=False)
    gf.gerar({}, fred=False)
    assert not any("stlouisfed" in u for u in urls)
