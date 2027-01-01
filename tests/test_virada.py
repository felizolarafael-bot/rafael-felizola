"""SITE-035: virada do ano. Os geradores seguem no ano anterior até o ano novo ter pelo menos 2 fechamentos diários."""
import json, os, pathlib, subprocess, sys

RAIZ = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ / "scripts"))
import gerar_performance as gp  # noqa: E402


def test_ano_novo_sem_dados_fica_no_anterior():
    assert gp.ano_dos_dados(["2026-12-30", "2026-12-31"]) == "2026"
    assert gp.ano_dos_dados(["2026-12-30", "2026-12-31", "2027-01-02"]) == "2026"          # 1 dia de 2027
    assert gp.ano_dos_dados(["2026-12-31", "2027-01-02", "2027-01-05"]) == "2027"          # 2 dias de 2027
    assert gp.ano_dos_dados(["2027-01-02"]) == "2027"                                      # sem ano anterior, usa o que há
    assert gp.ano_dos_dados([]) is None


def test_trades_seguem_o_ano_dos_rendimentos(tmp_path):
    import gerar_trades as gt
    site = tmp_path / "site"
    (site / "data").mkdir(parents=True)
    (site / "data" / "performance.json").write_text(json.dumps({"period": {"end": "2026-12-31"}}), encoding="utf-8")
    assert gt.ano_do_site(str(site), ["2026-12-29", "2027-01-02"]) == "2026"
    (site / "data" / "performance.json").write_text(json.dumps({"period": {"end": "2027-01-05"}}), encoding="utf-8")
    assert gt.ano_do_site(str(site), ["2026-12-29", "2027-01-02"]) == "2027"
    (site / "data" / "performance.json").unlink()
    assert gt.ano_do_site(str(site), ["2026-12-29", "2027-01-02"]) == "2027"                 # sem rendimentos: o último fechamento


def test_benchmark_aceita_comeco_de_ano():
    import gerar_benchmark as gb
    assert gb.minimo_de_dias(300) == 20
    assert gb.minimo_de_dias(3) == 2
    assert gb.minimo_de_dias(2) == 2


def test_baixar_pega_tambem_o_ano_anterior():
    t = (RAIZ / "scripts" / "gerar_performance.py").read_text(encoding="utf-8")
    assert '"start-date": f"{hoje.year - 1}-01-01"' in t
