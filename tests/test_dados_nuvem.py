"""SITE-033: os dados do site gerados na nuvem (.github/workflows/dados.yml), primeiro em paralelo com o PC."""
import json, os, pathlib, re, subprocess, sys

RAIZ = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ / "scripts"))
import comparar_dados as cd  # noqa: E402

WF = (RAIZ / ".github" / "workflows" / "dados.yml").read_text(encoding="utf-8")


def _grava(pasta, nome, obj):
    (pasta / "data").mkdir(parents=True, exist_ok=True)
    (pasta / "data" / f"{nome}.json").write_text(json.dumps(obj), encoding="utf-8")


def test_iguais_ignorando_horario(tmp_path):
    a, b = tmp_path / "pc", tmp_path / "nuvem"
    _grava(a, "performance", {"ytd_return_on_margin_pct": 127.2, "last_updated": "2026-12-31T07:30:03-03:00"})
    _grava(b, "performance", {"ytd_return_on_margin_pct": 127.2, "last_updated": "2026-12-31T07:45:10-03:00"})
    r = cd.comparar(a / "data", b / "data", ["performance"])
    assert r == [("performance", True, [])]


def test_aponta_a_chave_diferente(tmp_path):
    a, b = tmp_path / "pc", tmp_path / "nuvem"
    _grava(a, "performance", {"ytd_return_on_margin_pct": 127.2, "ytd_closed_trades": 206})
    _grava(b, "performance", {"ytd_return_on_margin_pct": 127.3, "ytd_closed_trades": 206})
    r = cd.comparar(a / "data", b / "data", ["performance"])
    assert r == [("performance", False, ["ytd_return_on_margin_pct"])]


def test_arquivo_faltando_conta_como_diferente(tmp_path):
    a, b = tmp_path / "pc", tmp_path / "nuvem"
    _grava(a, "benchmark", {"x": 1})
    (b / "data").mkdir(parents=True)
    r = cd.comparar(a / "data", b / "data", ["benchmark"])
    assert r[0][1] is False


def test_saida_nunca_mostra_valores(tmp_path):
    a, b = tmp_path / "pc", tmp_path / "nuvem"
    _grava(a, "performance", {"ytd_return_on_margin_pct": 127.2})
    _grava(b, "performance", {"ytd_return_on_margin_pct": 99.9})
    s = subprocess.run([sys.executable, str(RAIZ / "scripts" / "comparar_dados.py"), str(a / "data"), str(b / "data")],
                       capture_output=True, text=True)
    assert s.returncode == 0
    assert "DIFERENTE" in s.stdout and "99.9" not in s.stdout and "127.2" not in s.stdout


def test_workflow_nao_publica_dado_bruto():
    # só os JSON do site (em %) e os históricos públicos de mercado vão para o ramo site-dados
    adds = re.findall(r"git add (.+)", WF)
    assert adds, "o workflow não grava nada?"
    for linha in adds:
        assert not re.search(r"tx_raw|margem|base_eod|snapshot|posicoes", linha), linha
    assert "upload-artifact" not in WF


def test_workflow_esconde_a_conta_e_pula_sem_segredos():
    assert "::add-mask::" in WF and "TASTY_ACCOUNT" in WF
    assert re.search(r'if \[ -z "\$TASTY_REFRESH_TOKEN"', WF), "sem os segredos, a rotina deve sair sem erro"


def test_workflow_nao_mexe_no_main():
    assert "site-dados" in WF
    assert not re.search(r"git push[^\n]*\bmain\b", WF)


def test_journal_fica_privado():
    # decisão do Rafael (31/12/2026): a regra do journal não vai para o repositório público; vem do segredo
    assert not (RAIZ / "scripts" / "journal-rebuild.py").exists()
    assert "secrets.JOURNAL_REBUILD_PY" in WF
    assert re.search(r'printf .%s\\n. "\$JOURNAL_REBUILD_PY" > "\$J/journal-rebuild.py"', WF)
    assert not re.search(r"(cat|echo)[^\n]*journal-rebuild", WF), "o código do journal nunca vai para o registro"
