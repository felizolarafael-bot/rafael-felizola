"""SITE-030: no Farol, o resumo do dia fica aberto; os 11 marcadores e as datas além das 3 primeiras ficam em "ver mais"."""
import functools, http.server, os, threading
import pytest

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
pw = pytest.importorskip("playwright.sync_api")


@pytest.fixture(scope="module")
def url():
    class _H(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(_H, directory=RAIZ))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{srv.server_address[1]}/index.html"
    srv.shutdown()


def test_marcadores_e_agenda_em_ver_mais(url):
    with pw.sync_playwright() as p:
        b = p.chromium.launch(); pg = b.new_page()
        pg.add_init_script("(() => { const t = Date.parse('2026-12-31T15:00:00Z'); Date.now = () => t; })()")
        pg.route("**/raw.githubusercontent.com/**", lambda r: r.abort())
        pg.route("**/gc.zgo.at/**", lambda r: r.abort())
        pg.goto(url)
        pg.wait_for_selector("#fa-inf .fa-m", state="attached", timeout=15000)
        assert pg.is_visible("#fa-call") and pg.is_visible("#fa-layers") and pg.is_visible("#fa-quad")
        assert not pg.is_visible("#fa-inf .fa-m")                       # marcadores fechados
        assert pg.locator("#fa-events h4").count() <= 3                  # no máximo 3 datas abertas
        assert pg.locator("#fa-events-mais p").count() > 0 and not pg.is_hidden("#fa-events-mais-box")
        pg.click("text=Ver os 11 marcadores")
        assert pg.is_visible("#fa-inf .fa-m") and pg.is_visible("#fa-liq .fa-m")
        b.close()
