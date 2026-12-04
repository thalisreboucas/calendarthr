# Calendário THR

Visual personalizado do Power BI para seleção de datas, desenvolvido pela PWR Gestão.

![Calendário THR: layout Completo](docs/img/completo.png)

## Recursos
- 9 layouts: Completo, Só calendário, Compacto, Só botões, Ano e mês, Lista, Linha do tempo, Menu suspenso (nativo) e Pesquisa
- 30 atalhos dinâmicos (Hoje, Este Mês, Últimos N dias/meses, Ano fiscal...), recalculados ao reabrir o relatório
- Só dias úteis (sem fins de semana e feriados), ano fiscal configurável e semana ISO 8601
- Vários períodos com Ctrl + clique
- Comparação com período anterior, ano anterior ou personalizado
- Mapa de calor por medida
- Pesquisa por texto: `2025`, `nov 2025`, `15/11/2025`, `01/11 a 15/11/2025`, `1º tri 2025`, `últimos 30 dias`
- Editor visual completo (menu ... do visual › Editar), 7 temas e 5 estilos

## Exemplos

**Comparação de períodos com mapa de calor.** Outubro (tracejado) comparado com novembro; a cor de cada dia mostra o faturamento.

![Comparação e mapa de calor](docs/img/comparacao.png)

**Ano e mês por trimestre**, com mapa de calor do faturamento mensal.

![Ano e mês](docs/img/anoMes.png)

**Linha do tempo**: clique ou arraste; troca entre ano, trimestre, mês, semana e dia.

![Linha do tempo](docs/img/timeline.png)

| Pesquisa por texto | Lista (ano › mês › dia) |
|---|---|
| ![Pesquisa](docs/img/pesquisa.png) | ![Lista](docs/img/lista.png) |

**Temas e estilos**

![Temas](docs/img/temas.png)

**Editor visual** (menu ... do visual › Editar)

![Editor](docs/img/editor.png)

Detalhes de configuração em [GUIA_v1.1.md](GUIA_v1.1.md).

## Download
**[Baixar o Calendário THR 1.3.1 (.pbiviz)](https://github.com/thalisreboucas/calendarthr/raw/main/dist/CalendarioTHR-1.3.1.pbiviz)**

Versões anteriores:

| Versão | Arquivo |
|---|---|
| 1.3.1 (mais recente) | [CalendarioTHR-1.3.1.pbiviz](https://github.com/thalisreboucas/calendarthr/raw/main/dist/CalendarioTHR-1.3.1.pbiviz) |
| 1.3.0 | [CalendarioTHR-1.3.0.pbiviz](https://github.com/thalisreboucas/calendarthr/raw/main/dist/CalendarioTHR-1.3.0.pbiviz) |
| 1.2.0 | [CalendarioTHR-1.2.0.pbiviz](https://github.com/thalisreboucas/calendarthr/raw/main/dist/CalendarioTHR-1.2.0.pbiviz) |
| 1.1.0 | [CalendarioTHR-1.1.0.pbiviz](https://github.com/thalisreboucas/calendarthr/raw/main/dist/CalendarioTHR-1.1.0.pbiviz) |
| 1.0.19 | [CalendarioTHR-1.0.19.pbiviz](https://github.com/thalisreboucas/calendarthr/raw/main/dist/CalendarioTHR-1.0.19.pbiviz) |
| 1.0.18 | [CalendarioTHR-1.0.18.pbiviz](https://github.com/thalisreboucas/calendarthr/raw/main/dist/CalendarioTHR-1.0.18.pbiviz) |

## Instalar no Power BI
1. Baixe o `.pbiviz` acima.
2. No Power BI Desktop, em Visualizações, clique em **...** › **Importar um visual de um arquivo**.
3. Selecione o arquivo baixado.

## Desenvolvimento
```bash
npm install
npm install -g powerbi-visuals-tools
pbiviz start      # servidor de desenvolvimento
pbiviz package    # gera o .pbiviz em dist/
```

## Testes
```bash
node tests/dates.test.js          # lógica de datas e pesquisa
npm i -D jsdom@24                 # uma vez, para os testes abaixo
node tests/ui.test.js             # telas (navegador simulado)
node tests/visual.test.js         # filtros do visual (Power BI simulado)
```

## Autor
Thalis Rebouças · PWR Gestão · [pwrgestao.com](https://pwrgestao.com)
