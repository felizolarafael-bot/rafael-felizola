"""SITE-034: site mais leve no celular, aviso de dados parados e mês a mês legível no celular."""
import datetime as dt, functools, http.server, json, os, pathlib, re, sys, threading
import pytest

RAIZ = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ / "scripts"))
pw = pytest.importorskip("playwright.sync_api")
IMG = RAIZ / "assets" / "img"
CAPAS = sorted(re.findall(r'"src":\s*"(assets/img/[a-z0-9-]+\.jpg)"', (RAIZ / "assets/js/insights.js").read_text(encoding="utf-8")))


@pytest.fixture(scope="module")
def url():
    class _H(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(_H, directory=str(RAIZ)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{srv.server_address[1]}/index.html"
    srv.shutdown()


def _abre(p, url, largura=1366, sem_webp=False):
    pg = p.chromium.launch().new_page(viewport={"width": largura, "height": 900})
    for padrao in ("**/raw.githubusercontent.com/**", "**/gc.zgo.at/**", "**/fonts.googleapis.com/**"):
        pg.route(padrao, lambda r: r.abort())
    if sem_webp:
        pg.route("**/*-800.webp*", lambda r: r.abort())
    pg.goto(url)
    return pg


# ---------- 1. imagens mais leves
def test_cada_capa_tem_versao_leve():
    assert CAPAS, "nenhuma capa encontrada no insights.js"
    for c in CAPAS:
        leve = RAIZ / c.replace(".jpg", "-800.webp")
        assert leve.exists(), leve.name
        assert leve.stat().st_size < (RAIZ / c).stat().st_size * 0.5, leve.name


def test_cards_carregam_a_capa_leve(url):
    with pw.sync_playwright() as p:
        pg = _abre(p, url, 390)
        img = pg.locator("#insights .ins-cover img").first
        img.scroll_into_view_if_needed()
        pg.wait_for_function("(() => { const i = document.querySelector('#insights .ins-cover img'); return i && i.complete && i.naturalWidth > 0; })()")
        assert img.evaluate("i => i.currentSrc").endswith("-800.webp")


def test_sem_a_capa_leve_volta_para_a_original(url):
    with pw.sync_playwright() as p:
        pg = _abre(p, url, 390, sem_webp=True)
        img = pg.locator("#insights .ins-cover img").first
        img.scroll_into_view_if_needed()
        pg.wait_for_function("(() => { const i = document.querySelector('#insights .ins-cover img'); return i && i.complete && i.naturalWidth > 0; })()", timeout=10000)
        assert img.evaluate("i => i.currentSrc").endswith(".jpg")
        assert img.is_visible()


def test_brasao_leve():
    html = (RAIZ / "index.html").read_text(encoding="utf-8")
    m = re.search(r'<img class="hero-shield" src="(assets/img/[^"?]+)', html)
    assert m and m.group(1).endswith(".webp")
    assert (RAIZ / m.group(1)).stat().st_size < (IMG / "brasao.png").stat().st_size * 0.75   # WebP com transparência (sem perda no canal alfa)


def test_imagem_de_compartilhar_continua_jpg():
    html = (RAIZ / "index.html").read_text(encoding="utf-8")
    assert re.search(r'og:image" content="[^"]+compartilhar\.jpg', html)


# ---------- 2. aviso de dados parados
import vigia_dados as vd  # noqa: E402

FECHADOS = {"2026-12-25", "2027-01-01"}


def test_dias_uteis_pula_fim_de_semana_e_feriado():
    assert vd.dias_uteis("2026-12-23", "2026-12-28", FECHADOS) == 2   # 24 e 28 (25 feriado, 26-27 fim de semana)
    assert vd.dias_uteis("2026-12-30", "2027-01-04", FECHADOS) == 2   # 31 e 04
    assert vd.dias_uteis("2026-12-30", "2026-12-30", FECHADOS) == 0


def test_alerta_so_quando_as_duas_fontes_param():
    hoje = "2027-01-06"
    assert vd.parado(["2027-01-05"], hoje, FECHADOS) is False
    assert vd.parado(["2026-12-30", "2027-01-04"], hoje, FECHADOS) is False   # a nuvem está em dia
    assert vd.parado(["2026-12-30", "2026-12-30"], hoje, FECHADOS) is True    # 31, 04, 05, 06 = 4 dias úteis
    assert vd.parado([], hoje, FECHADOS) is True


def test_workflow_do_aviso():
    wf = (RAIZ / ".github/workflows/vigia.yml").read_text(encoding="utf-8")
    assert "schedule" in wf and "vigia_dados.py" in wf
    assert "site-dados" in wf


# ---------- 3. mês a mês legível no celular
def test_toque_na_barra_mostra_o_mes_grande(url):
    with pw.sync_playwright() as p:
        pg = _abre(p, url, 390)
        pg.wait_for_selector(".perf-bar-col", timeout=15000)
        col = pg.locator(".perf-bar-col").nth(1)
        col.scroll_into_view_if_needed()
        col.click()
        pick = pg.locator("#perf-month-pick")
        assert pick.is_visible()
        val = col.locator(".perf-bar-val").inner_text()
        lab = col.locator(".perf-bar-label").inner_text()
        assert val in pick.inner_text() and lab.rstrip("*") in pick.inner_text()
        assert float(pick.evaluate("e => parseFloat(getComputedStyle(e).fontSize)")) >= 16
        assert col.get_attribute("aria-pressed") == "true"


def test_barras_respondem_ao_teclado(url):
    with pw.sync_playwright() as p:
        pg = _abre(p, url, 390)
        pg.wait_for_selector(".perf-bar-col", timeout=15000)
        col = pg.locator(".perf-bar-col").nth(2)
        col.focus()
        pg.keyboard.press("Enter")
        assert col.locator(".perf-bar-val").inner_text() in pg.locator("#perf-month-pick").inner_text()


def test_no_computador_nada_muda(url):
    with pw.sync_playwright() as p:
        pg = _abre(p, url, 1366)
        pg.wait_for_selector(".perf-bar-col", timeout=15000)
        assert pg.locator("#perf-month-pick").is_hidden()
