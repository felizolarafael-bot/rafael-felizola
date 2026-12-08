"""Prints do site para a conferência do pull request (1280 e 390 px, PT e EN)."""
import functools, http.server, os, sys, threading
from playwright.sync_api import sync_playwright

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SAIDA = sys.argv[1] if len(sys.argv) > 1 else os.path.join(RAIZ, "prints")
SECOES = ["hero", "performance", "trades", "calendar"]

os.makedirs(SAIDA, exist_ok=True)
class _H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


h = functools.partial(_H, directory=RAIZ)
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), h)
threading.Thread(target=srv.serve_forever, daemon=True).start()
url = f"http://127.0.0.1:{srv.server_address[1]}/index.html"
with sync_playwright() as p:
    b = p.chromium.launch()
    for largura in (1280, 390):
        for lang in ("pt", "en"):
            pg = b.new_page(viewport={"width": largura, "height": 900})
            pg.goto(url)
            pg.wait_for_timeout(1500)
            if lang == "en":
                pg.click('[data-lang="en"]')
                pg.wait_for_timeout(500)
            for s in SECOES:
                el = pg.locator(f"#{s}")
                if el.count():
                    el.first.scroll_into_view_if_needed()
                    pg.wait_for_timeout(300)
                    el.first.screenshot(path=os.path.join(SAIDA, f"{largura}-{lang}-{s}.png"))
            pg.close()
    b.close()
srv.shutdown()
print("prints em", SAIDA)
