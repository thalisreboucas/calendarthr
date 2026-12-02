# Calendário THR 1.3.0: o que mudou e como configurar

## Novidades
| Recurso | Onde configurar (menu ... do visual › Editar) |
|---|---|
| Vários períodos com Ctrl + clique | Layout › Seleção › Vários períodos |
| Semana ISO 8601 | Layout › Datas › Numeração da semana |
| "Últimos N" sem contar hoje | Layout › Datas › "Últimos N" incluem hoje |
| Completar o período atual (padrão Tableau) | Layout › Datas › Completar o período atual |
| Data de referência fixa ou primeira data | Layout › Datas › Referência de "hoje" |
| Comparar com outro período | Análise › Comparação de períodos |
| Mapa de calor por medida | Campo "Mapa de calor" + Análise › Mapa de calor |
| Pesquisa: digitar data ou ano (1.3.0) | Layout › Tipo de visual › Pesquisa |
| Menu suspenso nativo (1.2.0) | Layout › Tipo de visual › Menu suspenso, ou Formatar › Aparência › Layout |

## Comparação de períodos: passo a passo
O visual filtra a coluna "Data" com o período escolhido e, ao mesmo tempo, filtra uma **segunda tabela de datas sem relacionamento** com o período de comparação.

1. Crie a tabela de comparação (Modelagem › Nova tabela):
```DAX
Calendário Comparação = SELECTCOLUMNS ( 'Calendário', "Data", 'Calendário'[Data] )
```
Não crie relacionamento dela com nenhuma tabela.

2. No editor do visual, aba Análise: ligue "Mostrar Comparar com" e preencha
   Tabela = `Calendário Comparação` e Coluna = `Data` (exatamente como aparecem no modelo).

3. Crie as medidas de comparação:
```DAX
Vendas Comparação =
IF (
    ISFILTERED ( 'Calendário Comparação'[Data] ),
    CALCULATE (
        [Vendas],
        REMOVEFILTERS ( 'Calendário' ),
        TREATAS ( VALUES ( 'Calendário Comparação'[Data] ), 'Calendário'[Data] )
    )
)

Variação % = DIVIDE ( [Vendas] - [Vendas Comparação], [Vendas Comparação] )
```

**Validar antes de publicar:** o filtro da tabela de comparação é aplicado numa coluna que não está nos campos do visual. Teste no Power BI Desktop se o cartão com `[Vendas Comparação]` muda ao trocar "Comparar com". Sem a tabela configurada, a comparação aparece só no calendário (contorno tracejado).

## Observações
- Sincronizar entre páginas só funciona com um único campo no visual (só "Data"). Com Feriado, Seleção padrão ou Mapa de calor preenchidos, o Power BI desliga a sincronização.
- "Só dias úteis" com períodos longos gera filtros grandes. Para muitos anos, prefira uma coluna "Dia útil" na tabela de datas.
- Testes: `node tests/dates.test.js`. Os de tela e do visual precisam de `npm i -D jsdom@24`.

## Menu suspenso nativo (1.2.0)
Uma caixa única cujo menu é desenhado pelo navegador e abre por cima do relatório, como a lista suspensa nativa do Power BI.
Ordem do menu: "Todas as datas", atalhos (aba Atalhos) e anos com seus meses (opcionalmente trimestres), seguindo o ano fiscal.
Limitações do menu do navegador: um item por vez e sem as cores do tema (segue o visual do Windows). Para marcar vários meses ou dias, use o layout Lista.

## Pesquisa (1.3.0)
O usuário digita e aperta Enter. O que funciona:

| Digitado | Filtra |
|---|---|
| `2025` | ano inteiro |
| `nov 2025`, `novembro de 2025`, `11/2025`, `2025-11` | mês |
| `nov`, `fev` | mês no ano atual |
| `15/11/2025`, `15/11/25`, `15 nov 2025`, `2025-11-15` | dia (segue o formato de data do visual) |
| `15/11` | dia no ano atual |
| `01/11 a 15/11/2025`, `de ... até ...`, `entre ... e ...`, `jan a mar 2025` | intervalo (o início sem ano herda o ano do fim) |
| `1º tri 2025`, `1t 2025`, `t3 2025`, `q4 25` | trimestre (fiscal, se configurado) |
| `2º semestre 2025`, `1s 2026` | semestre |
| `2025/26`, `af 2025` | ano fiscal |
| `últimos 45 dias`, `próximos 2 semanas`, `ultimos 3 meses` | período relativo |
| `mês passado`, `ano atual`, `hoje` ou o nome que você deu ao atalho | atalho (continua dinâmico ao reabrir) |
| apagar tudo + Enter, ou o X | limpa o filtro |

Acentos e maiúsculas não importam. Se não entender, a mensagem aparece em destaque e o filtro não muda.
As sugestões ao digitar usam a lista do navegador (atalhos, anos e os últimos 24 meses dos dados).
