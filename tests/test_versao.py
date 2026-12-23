# SITE-025: o rodapé mostra a versão do site (v1.NN, NN = número da última mudança SITE-0NN).
import pathlib, re

def test_rodape_tem_versao():
    html = pathlib.Path(__file__).resolve().parent.parent.joinpath("index.html").read_text(encoding="utf-8")
    m = re.search(r'<p class="footer-version" title="SITE-(\d{3}) · \d{2}/\d{2}/\d{4}">v1\.(\d+)</p>', html)
    assert m, "rodapé sem a versão"
    assert int(m.group(1)) == int(m.group(2)), "o número da versão deve ser o mesmo da mudança SITE"
