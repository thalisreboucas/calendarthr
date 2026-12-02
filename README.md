# Calendário THR

Visual personalizado do Power BI para seleção de datas, desenvolvido pela PWR Gestão.

## Recursos
- 9 layouts: Completo, Só calendário, Compacto, Só botões, Ano e mês, Lista, Linha do tempo, Menu suspenso (nativo) e Pesquisa
- 30 atalhos dinâmicos (Hoje, Este Mês, Últimos N dias/meses, Ano fiscal...), recalculados ao reabrir o relatório
- Só dias úteis (sem fins de semana e feriados), ano fiscal configurável e semana ISO 8601
- Vários períodos com Ctrl + clique
- Comparação com período anterior, ano anterior ou personalizado
- Mapa de calor por medida
- Pesquisa por texto: `2025`, `nov 2025`, `15/11/2025`, `01/11 a 15/11/2025`, `1º tri 2025`, `últimos 30 dias`
- Editor visual completo (menu ... do visual › Editar), 7 temas e 5 estilos

Detalhes de configuração em [GUIA_v1.1.md](GUIA_v1.1.md).

## Instalar no Power BI
Baixe o `.pbiviz` mais recente (pasta `dist` ou Releases) e, no Power BI Desktop, use
Visualizações › ... › Importar um visual de um arquivo.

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
