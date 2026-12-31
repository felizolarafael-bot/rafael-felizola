"""SITE-032: revisão no celular. As dicas (i) cabem na tela, são legíveis e fáceis de tocar."""
import functools, http.server, os, threading
import pytest

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
pw = pytest.importorskip("playwright.sync_api")

# caixa da dica (::after) em coordenadas da tela, a partir do bloco que a contém
CAIXA = """e => {
  const s = getComputedStyle(e, '::after');
  let cb = e; while (cb && getComputedStyle(cb).position === 'static') cb = cb.parentElement;
  const r = cb.getBoundingClientRect(), c = getComputedStyle(cb);
  const L = r.left + parseFloat(c.borderLeftWidth) + parseFloat(s.left);
  return { left: L, right: L + parseFloat(s.width), tt: s.textTransform, ls: s.letterSpacing };
}"""


@pytest.fixture(scope="module")
def url():
    class _H(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(_H, directory=RAIZ))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{srv.server_address[1]}/index.html"
    srv.shutdown()


def _abre(p, url, largura=360, en=False):
    pg = p.chromium.launch().new_page(viewport={"width": largura, "height": 800}, has_touch=True, is_mobile=True)
    pg.route("**/raw.githubusercontent.com/**", lambda r: r.abort())
    pg.route("**/gc.zgo.at/**", lambda r: r.abort())
    pg.route("**/fonts.googleapis.com/**", lambda r: r.abort())
    pg.goto(url)
    pg.wait_for_selector("#performance .perf-tile .info", timeout=15000)
    pg.wait_for_selector(".rescal-title .info", timeout=15000)
    if en:
        pg.click('[data-lang="en"]')
        pg.wait_for_timeout(600)
    return pg


def _toque(pg, x, y):
    # toque exato, sem a correção automática de alvo do Chromium (o Safari do iPhone não corrige)
    pg.evaluate("""([x, y]) => { const t = document.elementFromPoint(x, y);
      t.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: x, clientY: y })); }""", [x, y])


@pytest.mark.parametrize("largura", [360, 390, 414])
@pytest.mark.parametrize("en", [False, True])
def test_dicas_cabem_na_tela(url, largura, en):
    with pw.sync_playwright() as p:
        pg = _abre(p, url, largura, en)
        infos = pg.locator(".info:visible")
        fora = []
        for i in range(infos.count()):
            el = infos.nth(i)
            el.scroll_into_view_if_needed()
            el.focus()
            c = el.evaluate(CAIXA)
            if c["left"] < -1 or c["right"] > largura + 1:
                fora.append((el.get_attribute("aria-label")[:30], round(c["left"]), round(c["right"])))
        assert not fora, fora


def test_dica_do_calendario_sem_maiusculas(url):
    with pw.sync_playwright() as p:
        pg = _abre(p, url)
        c = pg.locator(".rescal-title .info").evaluate(CAIXA)
        assert c["tt"] == "none"
        assert c["ls"] in ("normal", "0px")


def test_toque_perto_do_i_abre_a_dica(url):
    with pw.sync_playwright() as p:
        pg = _abre(p, url)
        el = pg.locator("#performance .perf-tile .info").first
        el.scroll_into_view_if_needed()
        b = el.bounding_box()
        # 14 px à direita do centro do ícone, fora do círculo de ~10 px
        _toque(pg, b["x"] + b["width"] / 2 + 14, b["y"] + b["height"] / 2)
        pg.wait_for_timeout(200)
        assert pg.evaluate("document.activeElement && document.activeElement.classList.contains('info')")


def test_toque_longe_do_i_nao_abre(url):
    with pw.sync_playwright() as p:
        pg = _abre(p, url)
        el = pg.locator("#performance .perf-tile .info").first
        el.scroll_into_view_if_needed()
        b = el.bounding_box()
        _toque(pg, b["x"] + b["width"] / 2 + 60, b["y"] + b["height"] / 2 + 60)
        pg.wait_for_timeout(200)
        assert not pg.evaluate("document.activeElement && document.activeElement.classList.contains('info')")
