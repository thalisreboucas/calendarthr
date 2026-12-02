// Testes da lógica de datas do Calendário THR.
// Rodar na raiz do projeto:  node tests/dates.test.js
// Para testar outro fuso (Windows PowerShell):  $env:TZ="America/New_York"; node tests/dates.test.js
const { execFileSync } = require("child_process");
const path = require("path");
const root = path.join(__dirname, "..");
const out = path.join(root, ".tmp", "test");
execFileSync(process.execPath, [path.join(root, "node_modules/typescript/bin/tsc"),
  path.join(root, "src/dates.ts"), path.join(root, "src/config.ts"), path.join(root, "src/search.ts"),
  "--target", "es2022", "--module", "commonjs", "--outDir", out], { stdio: "inherit" });
const D = require(path.join(out, "dates.js")); const S = require(path.join(out, "search.js")); const C = require(path.join(out, "config.js"));
let pass=0, fail=[];
const k = d => d ? D.key(d) : null;
const rk = r => r ? `${k(r.start)}..${k(r.end)}` : null;
function eq(name, got, exp){ if (JSON.stringify(got)===JSON.stringify(exp)) pass++; else fail.push(`${name}: got ${JSON.stringify(got)} exp ${JSON.stringify(exp)}`); }
const t = new Date(2026,11,2); // qua 02/12/2026
// toDate / parse / format
eq("toDate iso", k(D.toDate("2015-12-10")), "2015-12-10");
eq("toDate bool", D.toDate(true), null);
eq("toDate lixo", D.toDate("abc"), null);
eq("parse dd/MM", k(D.parse("05/03/2026","dd/MM/yyyy")), "2026-03-05");
eq("parse ano 2 dig", k(D.parse("1/1/26","dd/MM/yyyy")), "2026-01-01");
eq("parse 31/02 invalido", D.parse("31/02/2026","dd/MM/yyyy"), null);
eq("parse iso", k(D.parse("2026-01-05","yyyy-MM-dd")), "2026-01-05");
eq("parse US", k(D.parse("03/05/2026","MM/dd/yyyy")), "2026-03-05");
eq("parse vazio", D.parse("","dd/MM/yyyy"), null);
eq("parse 29/02 bissexto", k(D.parse("29/02/2028","dd/MM/yyyy")), "2028-02-29");
eq("format", D.format(t,"dd.MM.yyyy"), "02.12.2026");
// presets (semana começa domingo)
const P = (key, opts={}) => rk(D.presetRange(key, opts.t||t, opts.min||new Date(2020,0,1), opts.max||new Date(2027,11,31), !!opts.mon, opts.fsm||0, opts.cur||null));
const exp = {
 hoje:"2026-12-02..2026-12-02", ontem:"2026-12-01..2026-12-01", amanha:"2026-12-03..2026-12-03",
 estaSemana:"2026-11-29..2026-12-05", semanaPassada:"2026-11-22..2026-11-28", proximaSemana:"2026-12-06..2026-12-12",
 esteMes:"2026-12-01..2026-12-31", mesPassado:"2026-11-01..2026-11-30", proximoMes:"2027-01-01..2027-01-31",
 trimestreAtual:"2026-10-01..2026-12-31", trimestrePassado:"2026-07-01..2026-09-30", semestreAtual:"2026-07-01..2026-12-31",
 esteAno:"2026-01-01..2026-12-31", anoPassado:"2025-01-01..2025-12-31", anoFechado:"2025-01-01..2025-12-31",
 anoAteHoje:"2026-01-01..2026-12-02", mesAteHoje:"2026-12-01..2026-12-02",
 ultimos7:"2026-11-26..2026-12-02", ultimos30:"2026-11-03..2026-12-02", ultimos90:"2026-09-04..2026-12-02",
 proximos7:"2026-12-02..2026-12-08", proximos30:"2026-12-02..2026-12-31",
 ultimos3mf:"2026-09-01..2026-11-30", ultimos6mf:"2026-06-01..2026-11-30", ultimos12mf:"2025-12-01..2026-11-30",
 dataMinima:"2020-01-01..2020-01-01", dataMaxima:"2027-12-31..2027-12-31", tudo:"2020-01-01..2027-12-31",
 mesmoPeriodoAA:"2025-12-01..2025-12-31"
};
Object.entries(exp).forEach(([kk,v])=>eq("preset "+kk, P(kk), v));
eq("ultimos12m termina hoje", P("ultimos12m"), "2026-01-01..2026-12-02");
eq("estaSemana seg", P("estaSemana",{mon:true}), "2026-11-30..2026-12-06");
eq("semana virada de ano (dom)", P("estaSemana",{t:new Date(2027,0,1)}), "2026-12-27..2027-01-02");
eq("trimestrePassado em jan", P("trimestrePassado",{t:new Date(2027,0,10)}), "2026-10-01..2026-12-31");
eq("mesPassado em 31/03", P("mesPassado",{t:new Date(2026,2,31)}), "2026-02-01..2026-02-28");
// fiscal abril (fsm=3)
const tf = new Date(2026,1,15);
eq("fiscal esteAno", P("esteAno",{t:tf,fsm:3}), "2025-04-01..2026-03-31");
eq("fiscal anoPassado", P("anoPassado",{t:tf,fsm:3}), "2024-04-01..2025-03-31");
eq("fiscal trimestre", P("trimestreAtual",{t:tf,fsm:3}), "2026-01-01..2026-03-31");
eq("fiscal trimestrePassado", P("trimestrePassado",{t:tf,fsm:3}), "2025-10-01..2025-12-31");
eq("fiscal semestre", P("semestreAtual",{t:tf,fsm:3}), "2025-10-01..2026-03-31");
eq("fiscal anoAteHoje", P("anoAteHoje",{t:tf,fsm:3}), "2025-04-01..2026-02-15");
// mesmo período AA
const R=(a,b)=>({start:a,end:b});
eq("AA fev bissexto", P("mesmoPeriodoAA",{cur:R(new Date(2024,1,1),new Date(2024,1,29))}), "2023-02-01..2023-02-28");
eq("AA fev -> bissexto", P("mesmoPeriodoAA",{cur:R(new Date(2025,1,1),new Date(2025,1,28))}), "2024-02-01..2024-02-29");
eq("AA parcial", P("mesmoPeriodoAA",{cur:R(new Date(2025,2,1),new Date(2025,2,15))}), "2024-03-01..2024-03-15");
// lastN
const L=(tt,n,u,b)=>rk(D.lastN(tt,n,u,b));
eq("ultimos 30d", L(t,30,"d",true), "2026-11-03..2026-12-02");
eq("ultimos 2 sem", L(t,2,"s",true), "2026-11-19..2026-12-02");
eq("ultimos 1 mes", L(new Date(2026,2,15),1,"m",true), "2026-02-16..2026-03-15");
eq("ultimos 1 mes em 31/03", L(new Date(2026,2,31),1,"m",true), "2026-03-01..2026-03-31");
eq("ultimos 1 ano", L(t,1,"a",true), "2025-12-03..2026-12-02");
eq("proximos 1 mes a partir de 15/01", L(new Date(2026,0,15),1,"m",false), "2026-01-15..2026-02-14");
eq("proximos 1 mes a partir de 31/01 (deveria ir até 28/02)", L(new Date(2026,0,31),1,"m",false), "2026-01-31..2026-02-28");
eq("proximos 1 ano a partir de 29/02/2024", L(new Date(2024,1,29),1,"a",false), "2024-02-29..2025-02-28");
// sameRange
eq("sameRange null", D.sameRange(null,null), true);
// mergeConfig
const m = C.mergeConfig({months:1.5, layout:"xyz", fontSize:"abc", presets:["hoje","hoje","foo"], colors:{primary:"#123456"}});
eq("merge months fracionado arredonda", m.months, 2);
eq("merge layout invalido", m.layout, "completo");
eq("merge fontSize invalido", m.fontSize, 13);
eq("merge presets dedup", m.presets, ["hoje"]);
eq("merge cor", m.colors.primary, "#123456");
eq("merge null", C.mergeConfig(null).layout, "completo");
eq("merge cor invalida rejeitada", C.mergeConfig({colors:{primary:"vermelho;}"}}).colors.primary, "#000000");
// número da semana (usado na linha do tempo)
eq("semana 05/04/2026 (dom)", D.weekNumber(new Date(2026,3,5),false), 15);
eq("semana 01/11/2026 (dom)", D.weekNumber(new Date(2026,10,1),false), 45);
eq("semana 01/01/2026", D.weekNumber(new Date(2026,0,1),false), 1);
eq("semana 31/12/2026 seg", D.weekNumber(new Date(2026,11,31),true), 53);
// rótulo fiscal e busca sem acento
eq("fiscalLabel civil", D.fiscalLabel(2026,0), "2026");
eq("fiscalLabel abril", D.fiscalLabel(2025,3), "2025/26");
eq("fiscalLabel virada de século", D.fiscalLabel(2099,3), "2099/00");
eq("norm acento", D.norm("Março"), "marco");
// cores
eq("cor rgba aceita", C.mergeConfig({colors:{primary:"rgba(0,0,0,.5)"}}).colors.primary, "rgba(0,0,0,.5)");
eq("cor nome aceita", C.mergeConfig({colors:{background:"transparent"}}).colors.background, "transparent");
eq("cor #abc aceita", C.mergeConfig({colors:{primary:"#abc"}}).colors.primary, "#abc");
eq("proximos 1 mes a partir de 30/01", L(new Date(2026,0,30),1,"m",false), "2026-01-30..2026-02-28");
eq("proximos 2 meses a partir de 31/12", L(new Date(2026,11,31),2,"m",false), "2026-12-31..2027-02-28");
eq("ultimos 1 ano em 29/02/2024", L(new Date(2024,1,29),1,"a",true), "2023-03-01..2024-02-29");
// ===== v1.1: semana ISO 8601 (conferido com calendários ISO) =====
const iso = (y,m,d)=>D.weekNumber(new Date(y,m-1,d), true, true);
eq("ISO 01/01/2026 (qui)", iso(2026,1,1), 1);
eq("ISO 29/12/2025 (seg)", iso(2025,12,29), 1);
eq("ISO 28/12/2025 (dom)", iso(2025,12,28), 52);
eq("ISO 01/01/2027 (sex)", iso(2027,1,1), 53);
eq("ISO 31/12/2026", iso(2026,12,31), 53);
eq("ISO 04/01/2021", iso(2021,1,4), 1);
eq("ISO 03/01/2021 (dom)", iso(2021,1,3), 53);
eq("ISO 02/12/2026", iso(2026,12,2), 49);
// ===== v1.1: Últimos N com opções =====
const O = {includeToday:false};
eq("ultimos 7d sem hoje", L(t,7,"d",true) && rk(D.lastN(t,7,"d",true,O)), "2026-11-25..2026-12-01");
eq("proximos 7d sem hoje", rk(D.lastN(t,7,"d",false,O)), "2026-12-03..2026-12-09");
eq("ultimos 3 meses completando", rk(D.lastN(t,3,"m",true,{completeCurrent:true})), "2026-10-01..2026-12-31");
eq("ultimos 2 semanas completando (seg)", rk(D.lastN(t,2,"s",true,{completeCurrent:true,monday:true})), "2026-11-23..2026-12-06");
eq("ultimos 1 ano completando (fiscal abril)", rk(D.lastN(t,1,"a",true,{completeCurrent:true,fsm:3})), "2026-04-01..2027-03-31");
eq("ultimos 2 anos completando", rk(D.lastN(t,2,"a",true,{completeCurrent:true})), "2025-01-01..2026-12-31");
eq("completar nao afeta dias", rk(D.lastN(t,7,"d",true,{completeCurrent:true})), "2026-11-26..2026-12-02");
const PO=(k,o)=>rk(D.presetRange(k,t,null,null,false,0,null,o));
eq("preset ultimos7 sem hoje", PO("ultimos7",O), "2026-11-25..2026-12-01");
eq("preset ultimos12m completando", PO("ultimos12m",{completeCurrent:true}), "2026-01-01..2026-12-31");
eq("preset ultimos12m sem hoje", PO("ultimos12m",O), "2026-01-01..2026-12-01");
eq("preset proximos30 sem hoje", PO("proximos30",O), "2026-12-03..2027-01-01");
// ===== v1.2: período de comparação =====
const PP=(a,b)=>rk(D.previousPeriod(R(a,b)));
eq("anterior meses inteiros (out-dez)", PP(new Date(2026,9,1),new Date(2026,11,31)), "2026-07-01..2026-09-30");
eq("anterior 1 mes (mar)", PP(new Date(2026,2,1),new Date(2026,2,31)), "2026-02-01..2026-02-28");
eq("anterior dias (7)", PP(new Date(2026,10,26),new Date(2026,11,2)), "2026-11-19..2026-11-25");
eq("anterior 1 dia", PP(t,t), "2026-12-01..2026-12-01");
eq("anterior ano inteiro", PP(new Date(2026,0,1),new Date(2026,11,31)), "2025-01-01..2025-12-31");
eq("anterior cruza horario de verao", PP(new Date(2026,2,10),new Date(2026,2,20)), "2026-02-27..2026-03-09");
eq("ano anterior", rk(D.sameLastYear(R(new Date(2026,10,26),new Date(2026,11,2)))), "2025-11-26..2025-12-02");
eq("daysIn com DST", D.daysIn(R(new Date(2026,2,1),new Date(2026,3,30))), 61);
// config nova
const cfgN = C.mergeConfig({todayMode:"fixa", anchorDate:"2026-06-30", weekStandard:"iso", compareMode:"anterior", compareTable:" Cal Comp ", compareColumn:"Data"});
eq("cfg fixa", [cfgN.todayMode, cfgN.anchorDate, cfgN.weekStandard, cfgN.compareMode, cfgN.compareTable], ["fixa","2026-06-30","iso","anterior","Cal Comp"]);
eq("cfg data fixa invalida", C.mergeConfig({anchorDate:"30/06/2026"}).anchorDate, "");
eq("cfg compare modo invalido", C.mergeConfig({compareMode:"xyz"}).compareMode, "nenhum");
eq("tema PWR tem cor de comparação", C.THEMES.pwrClaro.colors.compare, "#3C58B4");
// ===== Pesquisa (texto digitado) =====
{ const cfg = C.defaultConfig(); const T = new Date(2026,11,2);
  const q = (txt, c=cfg) => { const r = S.parseSearch(txt, c, T, new Date(2024,0,1), new Date(2026,11,31)); return r.clear ? "LIMPAR" : r.error ? "ERRO" : rk(r.range) + (r.preset ? " ["+r.preset+"]" : ""); };
  const casos = {
    "2025": "2025-01-01..2025-12-31",
    "  2025 ": "2025-01-01..2025-12-31",
    "nov 2025": "2025-11-01..2025-11-30",
    "Novembro de 2025": "2025-11-01..2025-11-30",
    "março 2024": "2024-03-01..2024-03-31",
    "marco/24": "2024-03-01..2024-03-31",
    "fev": "2026-02-01..2026-02-28",
    "11/2025": "2025-11-01..2025-11-30",
    "2025-11": "2025-11-01..2025-11-30",
    "15/11/2025": "2025-11-15..2025-11-15",
    "15/11/25": "2025-11-15..2025-11-15",
    "15/11": "2026-11-15..2026-11-15",
    "2025-11-15": "2025-11-15..2025-11-15",
    "15 nov 2025": "2025-11-15..2025-11-15",
    "01/11 a 15/11/2025": "2025-11-01..2025-11-15",
    "01/11/2025 a 15/11/2025": "2025-11-01..2025-11-15",
    "01/11/2025 até 15/11/2025": "2025-11-01..2025-11-15",
    "de 01/11/2025 a 15/11/2025": "2025-11-01..2025-11-15",
    "entre 01/11/2025 e 15/11/2025": "2025-11-01..2025-11-15",
    "jan 2025 - mar 2025": "2025-01-01..2025-03-31",
    "jan a mar 2025": "2025-01-01..2025-03-31",
    "1t a 2t 2025": "2025-01-01..2025-06-30",
    "2024 a 2025": "2024-01-01..2025-12-31",
    "15/11/2025 a 01/11/2025": "2025-11-01..2025-11-15",
    "1º tri 2025": "2025-01-01..2025-03-31",
    "1t 2025": "2025-01-01..2025-03-31",
    "t3 2025": "2025-07-01..2025-09-30",
    "q4 25": "2025-10-01..2025-12-31",
    "2 trimestre": "2026-04-01..2026-06-30",
    "2º semestre 2025": "2025-07-01..2025-12-31",
    "1s 2026": "2026-01-01..2026-06-30",
    "mês passado": "2026-11-01..2026-11-30 [mesPassado]",
    "HOJE": "2026-12-02..2026-12-02 [hoje]",
    "ano passado": "2025-01-01..2025-12-31 [anoPassado]",
    "últimos 30 dias": "2026-11-03..2026-12-02 [ultimos30]",
    "ultimos 45 dias": "2026-10-19..2026-12-02",
    "ultimos 3 meses": "2026-09-03..2026-12-02",
    "próximos 2 semanas": "2026-12-02..2026-12-15",
    "": "LIMPAR",
    "banana": "ERRO",
    "31/02/2025": "ERRO",
    "13/2025": "ERRO",
    "nov 2025 a xyz": "ERRO"
  };
  Object.entries(casos).forEach(([k,v]) => eq(`pesquisa "${k}"`, q(k), v));
  const us = Object.assign(C.defaultConfig(), {dateFormat:"MM/dd/yyyy"});
  eq("pesquisa formato americano", q("11/15/2025", us), "2025-11-15..2025-11-15");
  const fis = Object.assign(C.defaultConfig(), {fiscalStart:4});
  eq("pesquisa ano fiscal 2025/26", q("2025/26", fis), "2025-04-01..2026-03-31");
  eq("pesquisa AF 2025", q("af 2025", fis), "2025-04-01..2026-03-31");
  eq("pesquisa 1º tri fiscal", q("1t 2025", fis), "2025-04-01..2025-06-30");
  const nome = Object.assign(C.defaultConfig(), {labels:{esteMes:"Mês corrente"}});
  eq("pesquisa nome personalizado", q("mes corrente", nome), "2026-12-01..2026-12-31 [esteMes]");
  eq("sugestões", S.searchSuggestions(cfg, ["2025-11-01","2026-01-05"]).slice(-3), ["2025","jan 2026","nov 2025"]); }
process.exitCode = fail.length ? 1 : 0;
console.log(`TZ=${process.env.TZ||"local"}  OK=${pass}  FALHAS=${fail.length}`); fail.forEach(f=>console.log("  ✗ "+f));
