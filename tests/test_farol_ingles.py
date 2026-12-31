"""SITE-031: o Farol troca para inglês com o botão EN; em português continua igual."""
import functools, http.server, os, re, threading
import pytest

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
pw = pytest.importorskip("playwright.sync_api")
# palavras que só aparecem no Farol em português
PT = ["Motivos do dia", "Checklist da semana", "Quadrante", "Marcadores de", "Sem leitura", "A favor", "Contra:",
      "Cresce mais", "inflação", "Bolsa de Nova York", "em 12 meses", "Fonte:", "Cotações", "O que observar", "Ver mais"]


@pytest.fixture(scope="module")
def url():
    class _H(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(_H, directory=RAIZ))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{srv.server_address[1]}/index.html"
    srv.shutdown()


def _abre(p, url):
    pg = p.chromium.launch().new_page(viewport={"width": 1366, "height": 900})
    pg.route("**/raw.githubusercontent.com/**", lambda r: r.abort())
    pg.route("**/gc.zgo.at/**", lambda r: r.abort())
    pg.route("**/fonts.googleapis.com/**", lambda r: r.abort())
    pg.goto(url)
    pg.wait_for_selector("#farol-root.ready", timeout=15000)
    pg.evaluate("document.querySelectorAll('#farol details').forEach(d => d.open = true)")
    return pg


def _ingles(pg):
    pg.click('[data-lang="en"]')
    pg.wait_for_function("document.getElementById('farol-root').getAttribute('lang') === 'en'")
    return pg.inner_text("#farol")


def test_farol_em_ingles_sem_portugues(url):
    with pw.sync_playwright() as p:
        pg = _abre(p, url)
        t = _ingles(pg)
        assert "Today's reasons" in t and "What to watch" in t and "Quadrant" in t
        sobra = [w for w in PT if w in t]
        assert not sobra, sobra


def test_numeros_no_formato_americano(url):
    with pw.sync_playwright() as p:
        pg = _abre(p, url)
        t = _ingles(pg)
        assert re.search(r"[+−]\d+\.\d{2}%", t), "percentual com ponto decimal"
        assert not re.search(r"[+−]\d+,\d{2}%", t), "sobrou vírgula decimal"


def test_veredito_mantem_a_cor_no_ingles(url):
    with pw.sync_playwright() as p:
        pg = _abre(p, url)
        cor = pg.get_attribute("#fa-box", "class")
        _ingles(pg)
        assert pg.get_attribute("#fa-box", "class") == cor
        assert pg.inner_text("#fa-call") in ("Risk-on", "Weak risk-on", "Neutral", "Weak risk-off", "Risk-off", "No reading")


def test_volta_ao_portugues_igual(url):
    with pw.sync_playwright() as p:
        pg = _abre(p, url)
        antes = pg.inner_text("#farol")
        _ingles(pg)
        pg.click('[data-lang="pt"]')
        pg.wait_for_function("document.getElementById('farol-root').getAttribute('lang') === 'pt-BR'")
        pg.evaluate("document.querySelectorAll('#farol details').forEach(d => d.open = true)")
        assert pg.inner_text("#farol") == antes


def test_textos_fixos_tem_os_dois_idiomas(url):
    with pw.sync_playwright() as p:
        pg = _abre(p, url)
        chaves = pg.eval_on_selector_all("#farol [data-i18n]", "els => els.map(e => e.getAttribute('data-i18n'))")
        assert len(chaves) >= 15
        faltam = pg.evaluate("ks => ks.filter(k => !(k in window.I18N.pt) || !(k in window.I18N.en))", chaves)
        assert not faltam, faltam
