# Farol

Morning call diário de macroeconomia, geopolítica e mercados. A edição abre com a leitura do dia, os números, o calendário e as manchetes.

Os dados vêm de fontes públicas no momento da leitura:

- cotações: Yahoo Finance
- Selic, CDI, IPCA, PTAX, desocupação, IBC-Br e Focus: Banco Central do Brasil
- manchetes: g1, Agência Brasil, BBC, Al Jazeera e Federal Reserve
- especialistas no X: dois perfis por mesa (macro, geopolítica e mercados), com o post público recente quando a leitura do perfil traz texto
- calendário econômico: dados de alto e médio impacto da semana, no horário de Fortaleza; Copom e inflação do IBGE vêm de `src/lib/agenda-brasil.ts`, atualizado à mão
- veredito do dia: risk-on ou risk-off por três camadas (macro, liquidez e dia), com os motivos de cada lado e gatilhos
- regime: quatro quadrantes pela direção de crescimento e inflação dos EUA, com três marcadores de cada lado (FRED)
- liquidez: DXY, MOVE, conta do Tesouro, SOFR contra Fed Funds e repo do Fed
- checklist da semana, preenchido com as leituras do dia
- eventos de hoje e amanhã, com o que muda se o número vier acima ou abaixo
- placar: a primeira leitura de cada dia útil fica em `dados/historico.json` e é comparada com o fechamento

Não é recomendação de investimento.

## Rodar localmente

```bash
npm install
npm run dev
```

O servidor de desenvolvimento sobe em `http://127.0.0.1:3847`.

```bash
npm run build
npm start
```

A versão compilada sobe em `http://127.0.0.1:3857`.

Testes:

```bash
npm test
```
