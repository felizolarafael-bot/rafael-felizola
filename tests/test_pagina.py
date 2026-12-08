"""A página abre sem erro de JavaScript, toda chave de texto existe em PT e EN e os links internos levam a algum lugar."""
import functools, http.server, os, re, threading
import pytest

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
pw = pytest.importorskip("playwright.sync_api")


@pytest.fixture(scope="module")
def url():
    class _H(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass
    h = functools.partial(_H, directory=RAIZ)
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), h)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{srv.server_address[1]}/index.html"
    srv.shutdown()


def test_abre_sem_erro_e_textos_completos(url):
    html = open(os.path.join(RAIZ, "index.html"), encoding="utf-8").read()
    chaves = set(re.findall(r'data-i18n="([^"]+)"', html))
    with pw.sync_playwright() as p:
        b = p.chromium.launch()
        pg = b.new_page()
        erros = []
        pg.on("pageerror", lambda e: erros.append(str(e)))
        pg.goto(url)
        pg.wait_for_timeout(2500)
        faltam = pg.evaluate("""(ch) => { const I = window.I18N || {}; const out = [];
            for (const k of ch) for (const l of ['pt','en']) if (!(I[l] && k in I[l])) out.push(l + ':' + k); return out; }""", sorted(chaves))
        ids = set(pg.evaluate("() => [...document.querySelectorAll('[id]')].map(e => e.id)"))
        b.close()
    assert not erros, erros
    assert not faltam, f"chaves sem tradução: {faltam}"
    ancoras = set(re.findall(r'href="#([^"]+)"', html))
    assert ancoras <= ids, f"links internos sem destino: {sorted(ancoras - ids)}"
