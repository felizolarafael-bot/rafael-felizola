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
