"""Linha da B3 (Ibovespa) no comparativo: leitura da resposta do Yahoo, curva em % e validação. Dados fictícios."""
import json, os, sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "scripts"))
import gerar_benchmark as gb


def resposta(fech):
    ts = [1767139200 + i * 86400 for i in range(len(fech))]   # 2025-12-31 00:00 UTC em diante
    return json.dumps({"chart": {"result": [{"meta": {"gmtoffset": 0}, "timestamp": ts,
                                             "indicators": {"quote": [{"close": fech}]}}]}}).encode()


def test_le_fechamentos_e_ignora_nulos():
    fech = [100.0 + i for i in range(30)]
    fech[5] = None
    r = gb.fechamentos_ibov(resposta(fech))
    assert r["2025-12-31"] == 100.0 and len(r) == 29


def test_resposta_curta_e_recusada():
    try:
        gb.fechamentos_ibov(resposta([100.0, 101.0]))
        assert False
    except RuntimeError:
        pass


def test_curva_em_dolar_e_repete_dia_sem_pregao(tmp_path):
    itens = [{"date": "2025-12-30", "close": 100.0}, {"date": "2026-01-02", "close": 110.0}, {"date": "2026-01-05", "close": 99.0}]
    cambio = [{"date": "2025-12-30", "close": 5.0}, {"date": "2026-01-02", "close": 5.5}, {"date": "2026-01-05", "close": 5.0}]
    (tmp_path / "ibov_hist.json").write_text(json.dumps({"items": itens, "usdbrl": cambio}))
    c = gb.curva_ibov(str(tmp_path), "2025-12-31", ["2025-12-31", "2026-01-02", "2026-01-03", "2026-01-05"])
    # nível em US$: 20, 20, 20, 19,8
    assert c["2025-12-31"] == 0 and round(c["2026-01-02"], 6) == 0 and round(c["2026-01-03"], 6) == 0 and round(c["2026-01-05"], 6) == -1


def test_sem_cambio_nao_gera_linha_em_reais(tmp_path):
    (tmp_path / "ibov_hist.json").write_text(json.dumps({"items": [{"date": "2025-12-30", "close": 100.0}]}))
    assert gb.curva_ibov(str(tmp_path), "2025-12-31", ["2025-12-31"]) is None


def test_sem_arquivo_nao_gera_linha(tmp_path):
    assert gb.curva_ibov(str(tmp_path), "2025-12-31", ["2025-12-31"]) is None


def test_validacao_exige_ibov_em_todos_os_dias():
    s = [{"date": f"2026-01-{i + 1:02d}", "account_pct": 0.0 if i == 0 else 1.0, "spy_pct": 0.0 if i == 0 else 0.5} for i in range(25)]
    for i, p in enumerate(s):
        p["ibov_pct"] = 0.0 if i == 0 else 2.0
    d = {"series": s}
    assert gb.validar(d) == []
    del s[3]["ibov_pct"]
    assert any("Ibovespa" in e for e in gb.validar(d))
