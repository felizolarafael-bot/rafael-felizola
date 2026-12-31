"""SITE-027: o selo de data pula os dias de bolsa fechada (data/agenda-eua.json, eventos k='closed')."""
import functools, http.server, json, os, threading
import pytest

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
pw = pytest.importorskip("playwright.sync_api")
AGORA = "2026-12-28T15:00:00Z"   # segunda-feira depois do Natal


@pytest.fixture(scope="module")
def url():
    class _H(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(_H, directory=RAIZ))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{srv.server_address[1]}/index.html"
    srv.shutdown()


def _abre(p, url, fim=None, sem_agenda=False):
    pg = p.chromium.launch().new_page()
    pg.add_init_script("(() => { const t = Date.parse('%s'); Date.now = () => t; })()" % AGORA)
    pg.route("**/raw.githubusercontent.com/**", lambda r: r.abort())
    pg.route("**/gc.zgo.at/**", lambda r: r.abort())
    if sem_agenda:
        pg.route("**/data/agenda-eua.json*", lambda r: r.abort())
    if fim:
        for nome in ("performance", "benchmark"):
            d = json.load(open(os.path.join(RAIZ, "data", nome + ".json"), encoding="utf-8"))
            d["period"]["end"] = fim
            corpo = json.dumps(d)
            pg.route(f"**/data/{nome}.json*", (lambda c: (lambda r: r.fulfill(status=200, content_type="application/json", body=c)))(corpo))
    pg.goto(url)
    pg.wait_for_selector("#performance .selo", timeout=15000)
    return pg


def test_feriado_nao_conta(url):
    with pw.sync_playwright() as p:
        pg = _abre(p, url)
        f = ["2026-12-25", "2027-01-01"]
        assert pg.evaluate("f => window.__selo.diasUteis('2026-12-23','2026-12-28', f)", f) == 2
        assert pg.evaluate("f => window.__selo.diasUteis('2026-12-30','2027-01-04', f)", f) == 2


def test_sem_lista_conta_seg_a_sex(url):
    with pw.sync_playwright() as p:
        pg = _abre(p, url)
        assert pg.evaluate("() => window.__selo.diasUteis('2026-12-23','2026-12-28')") == 3


def test_pregao_reduzido_conta(url):
    with pw.sync_playwright() as p:
        pg = _abre(p, url)
        assert pg.evaluate("() => window.__selo.diasUteis('2026-12-23','2026-12-24', ['2026-12-25'])") == 1


def test_selo_nao_fica_vermelho_so_por_feriado(url):
    with pw.sync_playwright() as p:
        pg = _abre(p, url, fim="2026-12-23")
        txt = pg.inner_text("#performance .selo")
        assert "23/12/2026" in txt and "atrasado" not in txt


def test_atraso_de_verdade_continua_vermelho(url):
    with pw.sync_playwright() as p:
        pg = _abre(p, url, fim="2026-12-18")
        assert "atrasado" in pg.inner_text("#performance .selo")


def test_sem_agenda_o_selo_aparece(url):
    with pw.sync_playwright() as p:
        pg = _abre(p, url, fim="2026-12-23", sem_agenda=True)
        txt = pg.inner_text("#performance .selo")
        assert "23/12/2026" in txt and "atrasado" in txt   # sem agenda volta a contar seg a sex: 3 dias
