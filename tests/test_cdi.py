"""Linha dos juros brasileiros (CDI em dólar): leitura da resposta do Banco Central, curva em % e validação. Dados fictícios."""
import json, os, sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "scripts"))
import gerar_benchmark as gb


def resposta(n=30, v="0,055"):
    return json.dumps([{"data": f"{i + 1:02d}/01/2026", "valor": v} for i in range(n)]).encode()


def test_le_taxas_com_virgula_ou_ponto():
    assert gb.taxas_cdi(resposta())["2026-01-05"] == 0.055
    assert gb.taxas_cdi(resposta(v="0.055"))["2026-01-05"] == 0.055


def test_resposta_curta_ou_absurda_e_recusada():
    for ruim in (resposta(n=3), resposta(v="5,0")):
        try:
            gb.taxas_cdi(ruim); assert False
        except RuntimeError:
            pass


def _pasta(tmp_path, cambio):
    (tmp_path / "cdi_hist.json").write_text(json.dumps({"items": [
        {"date": "2025-12-31", "rate": 9.0}, {"date": "2026-01-02", "rate": 1.0}, {"date": "2026-01-05", "rate": 1.0}]}))
    (tmp_path / "ibov_hist.json").write_text(json.dumps({"items": [], "usdbrl": cambio}))


def test_curva_em_dolar_ignora_taxa_ate_d0_e_repete_dia_sem_taxa(tmp_path):
    _pasta(tmp_path, [{"date": "2025-12-30", "close": 5.0}, {"date": "2026-01-05", "close": 5.0}])
    c = gb.curva_cdi(str(tmp_path), "2025-12-31", ["2025-12-31", "2026-01-02", "2026-01-03", "2026-01-05"])
    assert c["2025-12-31"] == 0
    assert round(c["2026-01-02"], 6) == 1 and round(c["2026-01-03"], 6) == 1
    assert round(c["2026-01-05"], 4) == round((1.01 * 1.01 - 1) * 100, 4)


def test_dolar_sobe_reduz_retorno(tmp_path):
    _pasta(tmp_path, [{"date": "2025-12-30", "close": 5.0}, {"date": "2026-01-05", "close": 5.5}])
    c = gb.curva_cdi(str(tmp_path), "2025-12-31", ["2026-01-05"])
    assert round(c["2026-01-05"], 4) == round((1.0201 / 1.1 - 1) * 100, 4)


def test_sem_cdi_ou_sem_cambio_nao_gera_linha(tmp_path):
    assert gb.curva_cdi(str(tmp_path), "2025-12-31", ["2025-12-31"]) is None
    _pasta(tmp_path, [])
    assert gb.curva_cdi(str(tmp_path), "2025-12-31", ["2025-12-31"]) is None


def test_validacao_cdi():
    base = [{"date": f"2026-01-{i + 1:02d}", "account_pct": 0, "spy_pct": 0, "cdi_pct": 0} for i in range(25)]
    assert not any("CDI" in e for e in gb.validar({"series": base, "period": {}}))
    base[3]["cdi_pct"] = 500
    assert any("CDI" in e for e in gb.validar({"series": base, "period": {}}))
