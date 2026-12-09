"""Os extratos publicados em extratos/ (repositório público) precisam estar velados:
sem número da conta, endereço, quantidade, preço, valor em dólar, porcentagem
nem referência de transferência.
Compra/venda (BOUGHT/SOLD) pode aparecer (decisão do Rafael 08/12/2026). Cada extrato só pode ser publicado 30 dias depois do último dia do mês (decisão do Rafael 08/12/2026). Só o texto legal da corretora (SIPC, capital da Apex) pode ter valores."""
import calendar, datetime, glob, os, re
import pymupdf
import pytest

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PDFS = sorted(glob.glob(os.path.join(RAIZ, "extratos", "*.pdf")))
LEGAL = re.compile(r"SIPC|capital|insurance|million|excess|ceiling|claims|1\.6045|1-2 business|section|regulation", re.I)
PROIBIDO = [
    ("número da conta", re.compile(r"5WX-?69016|\b\d[A-Z]{2}-?\d{5}", re.I)),
    ("endereço", re.compile(r"\bRUA\b|SOBRAL|62040|NELSON|TAVARES", re.I)),
    ("referência de transferência", re.compile(r"\b(SEN|FFS)\(\d+\)|FedRef\s+\w*\d")),
    ("valor, preço ou %", re.compile(r"\$\s*-?\d|\d\.\d|\d%|\d,\d{3}")),
]


def test_tem_extratos():
    assert PDFS, "pasta extratos/ vazia"


@pytest.mark.parametrize("pdf", PDFS, ids=[os.path.basename(p) for p in PDFS])
def test_extrato_velado(pdf):
    doc = pymupdf.open(pdf)
    achados = []
    for n, page in enumerate(doc, 1):
        for linha in page.get_text().splitlines():
            if LEGAL.search(linha):
                continue
            for nome, rx in PROIBIDO:
                if rx.search(linha):
                    achados.append(f"p.{n} {nome}: {linha.strip()[:80]}")
    meta = " ".join(str(v) for v in (doc.metadata or {}).values())
    assert not re.search(r"5WX|69016", meta), "número da conta nos metadados"
    assert not achados, "extrato não velado:\n" + "\n".join(achados[:20])


ATRASO_DIAS = 30


@pytest.mark.parametrize("pdf", PDFS, ids=[os.path.basename(p) for p in PDFS])
def test_extrato_com_30_dias_de_atraso(pdf):
    m = re.match(r"(\d{4})-(\d{2})-", os.path.basename(pdf))
    assert m, "nome do extrato deve começar com AAAA-MM-"
    ano, mes = int(m.group(1)), int(m.group(2))
    fim = datetime.date(ano, mes, calendar.monthrange(ano, mes)[1])
    liberado = fim + datetime.timedelta(days=ATRASO_DIAS)
    assert datetime.date.today() >= liberado, f"{os.path.basename(pdf)} só pode ser publicado a partir de {liberado}"
