# rafael-felizola

Site pessoal de Rafael Felizola, trader. Bilíngue (PT/EN), estático, publicado no GitHub Pages.

## Fonte oficial e como uma mudança entra no ar (desde 08/12/2026)

Este repositório é a **fonte oficial** do site (decisão do Rafael, 08/12/2026). A pasta `My Site` no Google Drive é cópia.

1. Toda mudança entra por **pull request**, nunca direto no `main`. O ramo se chama `grok/<assunto>` ou `claude/<assunto>`, e o título do PR é "SITE-NNN — assunto".
2. A **conferência automática** (`.github/workflows/conferencia.yml`) roda sozinha em todo PR:
   - os dados de `data/` e do Mercúrio (`m/b5197432b58d/data/`) não podem ter dinheiro, conta, strike nem posição;
   - os testes precisam passar;
   - a página não pode ter erro, texto sem tradução nem link quebrado;
   - os prints em 1280 e 390 px, PT e EN, ficam anexados ao PR.
3. O **Claude** (auditor) confere o PR e comenta "aprovado pelo auditor" ou "devolvido — motivo".
4. O **Rafael** aprova e faz o merge. O site é atualizado em 1 a 2 minutos. Para voltar atrás, basta reverter o PR.

Exceção temporária: a atualização dos números (`data/*.json`) ainda é enviada pelo PC do Rafael às 23:30 e às 07:30, até o robô do GitHub assumir (etapa 4).

## Regras do projeto

- Rendimentos **só em porcentagem**. Nunca valores em dólar, saldo, preço, strike, tamanho de posição ou número de conta. O repositório é **público**: dados brutos da corretora (`tx_raw.json`, `margem_eod.json`) e credenciais nunca entram aqui (ver `.gitignore`).
- **Fidelidade total aos dados:** nenhum número é inventado ou calculado à mão. Tudo sai dos scripts a partir da tastytrade (somente leitura).
- **Extratos da corretora (`extratos/`) só velados e com 30 dias de atraso.** Cada PDF só entra depois de velado (sem número da conta, endereço, quantidade, preço, valor em dólar, porcentagem nem referência de transferência; compra/venda pode aparecer) e só 30 dias depois do último dia do mês a que se refere. Regra do Rafael (08/12/2026), conferida por `tests/test_extratos.py`: o PR fica vermelho se qualquer extrato violar uma delas. Programas para velar e conferir: `Claude outputs\notas-veladas` no Drive (`velar.py`, `teste_visita.py`).
- **Mercado Financeiro** é nome próprio: sempre com as iniciais maiúsculas.
- O aviso **"Resultados passados não garantem resultados futuros. Não é recomendação de investimento."** aparece no rodapé e em Rendimentos.

## Estrutura

```
index.html                  página única (Início, Sobre, Mercados, Rendimentos, Operações, Mercúrio, Agenda dos EUA, Artigos, Contato)
assets/css/style.css        visual: fundo #0a0e14, dourado #c9a227, DM Sans + JetBrains Mono
assets/js/main.js           textos PT/EN (window.I18N), troca de idioma, menu
assets/js/performance.js    card de Rendimentos (data/performance.json)
assets/js/benchmark.js      conta inteira × S&P 500 (data/benchmark.json)
assets/js/rescal.js         calendário de resultados em % (campo daily do performance.json)
assets/js/trades.js         Operações (data/trades-fechados.json)
assets/js/calendario.js     Agenda dos EUA (data/agenda-eua.json, fontes oficiais)
assets/js/insights.js       artigos
data/*.json                 só porcentagens e contagens (gerados pelos scripts)
m/b5197432b58d/             Mercúrio (painel de GEX), gravado pela rodada do GEX
scripts/gerar_performance.py, gerar_trades.py, gerar_benchmark.py   geram os JSON de data/ (conta e credenciais só por variável de ambiente)
scripts/validate_data.py, validate_performance.py                    conferem os JSON antes de publicar
scripts/sanitizar_mercurio.py                                       tira dólar, saldo, crédito, margem e strike do painel Mercúrio
tools/journal-rebuild.py    cópia da regra de contagem de trades do TT Journal (JOURNAL_ROLAGEM=1: cada rolagem é um trade novo)
tools/prints.py             prints do site para a conferência
tests/                      testes (dados fictícios; nunca dados reais da corretora)
.github/                    conferência automática e CODEOWNERS (aprovação do Rafael)
```

## Contrato do `data/performance.json`

O site lê apenas estes campos (os demais são ignorados):

| Campo | Uso |
|---|---|
| `ytd_return_on_margin_pct` | número grande "No ano" (mostrado com 1 casa decimal) |
| `ytd_closed_trades` | trades fechados no ano |
| `ytd_win_rate_pct` | taxa de acerto |
| `period.start`, `period.end` | período exibido; o mês de `end` é marcado `*` se `notes` contiver "parcial" |
| `monthly[]` → `month` (AAAA-MM), `return_on_margin_pct`, `closed_trades` | gráfico; `closed_trades = 0` aparece como "—" |
| `method.name/numerator/denominator/monthly/ytd/excluded` | "Como é calculado" (PT vem do arquivo; EN é tradução fixa em performance.js) |
| `account_label` | linha "Tastytrade (conta pessoal)" |
| `last_updated` | "Atualizado em" |

Para atualizar os rendimentos basta substituir esse arquivo e publicar — não é preciso mexer no código.
Se o arquivo não carregar, a seção mostra "Dados indisponíveis no momento" (nunca números antigos embutidos).

## Onde roda

- **Site no ar:** GitHub Pages, a partir do ramo `main` (raiz). Endereço: https://felizolarafael-bot.github.io/rafael-felizola/
- **Números (`data/*.json`):** hoje gerados pelo PC do Rafael (tarefa "TT Rendimentos Site Manha", 23:30 e 07:30 de Fortaleza, dias úteis). Na etapa 4, passam ao GitHub Actions, com uma semana rodando em paralelo para conferência.
- **Mercúrio (`m/`):** gravado pela rodada do GEX (projeto GEX - Mercúrio). O JSON e a página públicos ficam só em porcentagem: depois do `publicar_gex.ps1`, rode `python scripts/sanitizar_mercurio.py` antes de enviar. Sem isso o painel volta a trazer saldo, P&L em dólar, crédito, margem e strike.

## Pendente (plano de 08/12/2026)

- Etapa 4: números gerados pelo GitHub Actions (credenciais da tastytrade nos segredos do repositório, cadastradas pelo Rafael).
- Etapa 5: alerta no Discord quando os dados não forem atualizados.
- Etapa 6: GEX - Mercúrio em repositório privado próprio.
