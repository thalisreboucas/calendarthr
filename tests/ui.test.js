// Testes de tela do Calendário THR (navegador simulado).
// Precisa do jsdom uma vez:  npm i -D jsdom@24
// Rodar na raiz do projeto:  node tests/ui.test.js
const { execFileSync } = require("child_process");
const path = require("path");
const root = path.join(__dirname, "..");
const out = path.join(root, ".tmp", "test-ui");
let JSDOM;
try { ({ JSDOM } = require("jsdom")); } catch { console.log("jsdom não instalado: rode  npm i -D jsdom@24"); process.exit(0); }
execFileSync(process.execPath, [path.join(root, "node_modules/typescript/bin/tsc"), path.join(root, "src/picker.ts"),
  "--target", "es2022", "--module", "commonjs", "--outDir", out], { stdio: "inherit" });
const dom = new JSDOM("<!doctype html><body></body>");
Object.assign(global, { window: dom.window, document: dom.window.document, HTMLElement: dom.window.HTMLElement });
const { Picker } = require(path.join(out, "picker.js")); const C = require(path.join(out, "config.js")); const D = require(path.join(out, "dates.js"));
let ok=0, bad=[]; const eq=(n,g,e)=>{ if(JSON.stringify(g)===JSON.stringify(e)) ok++; else bad.push(`${n}: got ${JSON.stringify(g)} exp ${JSON.stringify(e)}`); };
const keys=[]; for(let d=new Date(2024,0,1); D.key(d)<="2026-12-31"; d=D.addDays(d,1)) keys.push(D.key(d));
const data={min:new Date(2024,0,1), max:new Date(2026,11,31), holidays:new Set(["2026-11-20"]), keys};
function mk(over, cb){ const host=document.createElement("div"); document.body.appendChild(host);
  const cfg=Object.assign(C.defaultConfig(), over); const calls=[]; const p=new Picker(host,cfg,(r,days,preset)=>calls.push({r:r&&`${D.key(r.start)}..${D.key(r.end)}`, n:days?days.length:null, preset}));
  p.setData(data); return {p,host,calls}; }

// 1) Só dias úteis: período só de fim de semana -> filtra o período (sem lista de dias)
{ const {p,calls}=mk({bizOnly:true, applyMode:"instantaneo"}); p.choosePreset = p.choosePreset;
  p["setDraft"]({start:new Date(2026,10,28), end:new Date(2026,10,29)}, null);
  eq("biz só fds", calls.at(-1), {r:"2026-11-28..2026-11-29", n:null, preset:null}); }
// 2) Só dias úteis em novembro/2026 (20/11 feriado): 21 dias úteis - 1 = 20
{ const {p,calls}=mk({bizOnly:true, applyMode:"instantaneo"}); p["choosePreset"]("mesPassado");
  eq("biz mês passado", calls.at(-1), {r:"2026-11-01..2026-11-30", n:20, preset:"mesPassado"}); }
// 3) getState carrega biz e preset nBack completo
{ const {p}=mk({}); p.setBizOnly(true); p.setActivePreset("nBack:30:d"); const st=p.getState(); eq("getState biz", st.biz, true); eq("getState preset N", st.preset, "nBack:30:d"); }
// 4) Ano e mês (grade) com ano fiscal em abril
{ const {p,host}=mk({layout:"anoMes", ymStyle:"grade", fiscalStart:4, autoScale:false, todayMode:"sistema"});
  p.render();
  eq("anos fiscais", [...host.querySelectorAll(".yb")].map(b=>b.textContent), ["2024/25","2025/26","2026/27"]);
  eq("1º tri fiscal", host.querySelector(".ymq .ymc .ymc-n").textContent, "Abr");
  eq("último mês da grade", [...host.querySelectorAll(".ymc-n")].at(-1).textContent, "Mar 27");
  host.querySelector(".ymq-h").click();
  eq("clique 1º tri fiscal", p.getRange() && `${D.key(p.getRange().start)}..${D.key(p.getRange().end)}`, "2026-04-01..2026-06-30");
  [...host.querySelectorAll(".yb")].find(b=>b.textContent==="2025/26").click();
  eq("clique ano fiscal", `${D.key(p.getRange().start)}..${D.key(p.getRange().end)}`, "2025-04-01..2026-03-31"); }
// 5) Ano e mês civil continua igual
{ const {p,host}=mk({layout:"anoMes", ymStyle:"faixa", autoScale:false});
  p.render(); eq("anos civis", [...host.querySelectorAll(".yb")].map(b=>b.textContent), ["2024","2025","2026"]);
  eq("meses civis", [...host.querySelectorAll(".mb")].map(b=>b.textContent).slice(0,2), ["Jan","Fev"]); }
// 6) Linha do tempo: trimestre fiscal e semana
{ const {p,host}=mk({layout:"timeline", tlGrain:"trimestre", fiscalStart:4, autoScale:false});
  p.render(); const u=[...host.querySelectorAll(".tl-u")];
  eq("tl 1ª unidade", u[0].title, "4º trimestre de 2023/24"); eq("tl 2ª", u[1].title, "1º trimestre de 2024/25"); }
{ const {p,host}=mk({layout:"timeline", tlGrain:"ano", fiscalStart:4, autoScale:false});
  p.render(); eq("tl anos fiscais", [...host.querySelectorAll(".tl-b")].map(e=>e.textContent), ["2023/24","2024/25","2025/26","2026/27"]); }
// 7) Lista: busca sem acento
{ const {p,host}=mk({layout:"lista", listSearch:true, showHeader:false, autoScale:false});
  p["query"]="marco"; p.render(); const labels=[...host.querySelectorAll(".lr.l1 .ll")].map(e=>e.textContent);
  eq("busca marco", labels.length>0 && labels.every(l=>l==="Março"), true); }
// 8) Calendário renderiza 42 células e marca feriado
{ const {p,host}=mk({layout:"calendario", autoScale:false}); p["goTo"](new Date(2026,10,1)); p.render();
  eq("células", host.querySelectorAll(".dg .dc").length, 42); eq("feriado", !!host.querySelector('.dc.hol[data-k="2026-11-20"]'), true); }
// ===== v1.1: data de referência =====
{ const P2 = require(path.join(out, "picker.js"));
  eq("ref fixa", D.key(P2.refDate(Object.assign(C.defaultConfig(),{todayMode:"fixa",anchorDate:"2025-06-30"}), data)), "2025-06-30");
  eq("ref primeira data", D.key(P2.refDate(Object.assign(C.defaultConfig(),{todayMode:"minData"}), data)), "2024-01-01");
  eq("ref fixa vazia cai p/ hoje", D.key(P2.refDate(Object.assign(C.defaultConfig(),{todayMode:"fixa"}), data)), D.key(D.today())); }
// ===== v1.1: vários períodos com Ctrl + clique =====
{ const {p,host,calls}=mk({layout:"calendario", applyMode:"instantaneo", autoScale:false});
  p["goTo"](new Date(2026,10,1)); p.render();
  const click=(k,ctrl)=>host.querySelector(`.dc[data-k="${k}"]`).dispatchEvent(new window.MouseEvent("click",{bubbles:true,ctrlKey:!!ctrl}));
  click("2026-11-02"); click("2026-11-04");
  eq("1º período", calls.at(-1), {r:"2026-11-02..2026-11-04", n:null, preset:null});
  click("2026-11-16",true); click("2026-11-18");
  eq("2 períodos -> 6 dias", calls.at(-1), {r:"2026-11-02..2026-11-18", n:6, preset:null});
  eq("meio entre períodos não marcado", host.querySelector('.dc[data-k="2026-11-10"]').classList.contains("in"), false);
  eq("2º período marcado", host.querySelector('.dc[data-k="2026-11-17"]').classList.contains("in"), true);
  eq("estado envia dias soltos", p.getState().days.length, 6);
  click("2026-11-20"); click("2026-11-21");
  eq("clique normal recomeça", calls.at(-1), {r:"2026-11-20..2026-11-21", n:null, preset:null}); }
{ const {p}=mk({layout:"calendario"}); p.setDays(["2026-11-02","2026-11-03","2026-11-10","2026-11-11"]);
  eq("setDays reconstrói 2 períodos", p.getRanges().map(r=>`${D.key(r.start)}..${D.key(r.end)}`), ["2026-11-02..2026-11-03","2026-11-10..2026-11-11"]); }
{ const {p,host,calls}=mk({layout:"calendario", applyMode:"instantaneo", autoScale:false, multiRange:false});
  p["goTo"](new Date(2026,10,1)); p.render();
  const click=(k,ctrl)=>host.querySelector(`.dc[data-k="${k}"]`).dispatchEvent(new window.MouseEvent("click",{bubbles:true,ctrlKey:!!ctrl}));
  click("2026-11-02"); click("2026-11-04"); click("2026-11-16",true); click("2026-11-18");
  eq("multiRange desligado ignora Ctrl", calls.at(-1).r, "2026-11-16..2026-11-18"); }
// ===== v1.1: linha do tempo com semana ISO =====
{ const {p,host}=mk({layout:"timeline", tlGrain:"semana", weekStandard:"iso", autoScale:false});
  p.render(); const u=[...host.querySelectorAll(".tl-u")];
  const dez = u.find(x=>x.title.startsWith("29/12/2025"));
  eq("semana ISO 29/12/2025 = S1", dez && dez.querySelector(".tl-b").textContent, "S1"); }
// ===== v1.2: comparação =====
{ const {p,host,calls}=mk({layout:"completo", applyMode:"instantaneo", autoScale:false, showCompare:true, compareMode:"anterior"});
  Object.defineProperty(host.querySelector(".thr"),"clientWidth",{value:900}); Object.defineProperty(host.querySelector(".thr"),"clientHeight",{value:600});
  p["choosePreset"]("mesPassado");
  eq("comparação anterior", (()=>{const c=p.getCompare(); return `${D.key(c.start)}..${D.key(c.end)}`;})(), "2026-10-01..2026-10-31");
  p["goTo"](new Date(2026,9,1)); p.render();
  eq("dias de comparação marcados", host.querySelectorAll(".dc.cmp").length, 31);
  eq("controle Comparar com visível", !!host.querySelector(".cmpc-s"), true);
  const sel=host.querySelector(".cmpc-s"); sel.value="anoAnterior"; sel.onchange();
  eq("troca p/ ano anterior", (()=>{const c=p.getCompare(); return `${D.key(c.start)}..${D.key(c.end)}`;})(), "2025-11-01..2025-11-30");
  eq("troca reaplica filtro", calls.length, 2);
  eq("estado leva comparação", p.getState().cmp, "anoAnterior"); }
{ const {p,host}=mk({layout:"calendario", applyMode:"instantaneo", autoScale:false, showCompare:true, compareMode:"personalizado"});
  p["setDraft"]({start:new Date(2026,10,2), end:new Date(2026,10,6)}, null);
  p["goTo"](new Date(2026,10,1)); p["editCmp"]=true; p.render();
  const click=k=>host.querySelector(`.dc[data-k="${k}"]`).dispatchEvent(new window.MouseEvent("click",{bubbles:true}));
  click("2026-11-16"); click("2026-11-20");
  eq("comparação personalizada", (()=>{const c=p.getCompare(); return `${D.key(c.start)}..${D.key(c.end)}`;})(), "2026-11-16..2026-11-20");
  eq("seleção principal intacta", `${D.key(p.getRange().start)}..${D.key(p.getRange().end)}`, "2026-11-02..2026-11-06");
  const st=p.getState(); eq("estado personalizado", [st.cmp, st.cmpStart, st.cmpEnd], ["personalizado","2026-11-16","2026-11-20"]); }
// ===== v1.2: mapa de calor =====
{ const heat=new Map([["2026-11-02",10],["2026-11-03",100],["2026-11-04",55]]);
  const host=document.createElement("div"); document.body.appendChild(host);
  const p=new Picker(host, Object.assign(C.defaultConfig(),{layout:"calendario", autoScale:false}), ()=>{});
  p.setData(Object.assign({},data,{heat, heatName:"Vendas"})); p["goTo"](new Date(2026,10,1)); p.render();
  const c3=host.querySelector('.dc[data-k="2026-11-03"]'), c2=host.querySelector('.dc[data-k="2026-11-02"]');
  eq("calor no máximo", c3.style.getPropertyValue("--heat"), "90%");
  eq("calor no mínimo", c2.style.getPropertyValue("--heat"), "12%");
  eq("dica com valor", c3.title.includes("Vendas: 100"), true);
  eq("dia sem valor sem calor", host.querySelector('.dc[data-k="2026-11-05"]').classList.contains("heat"), false);
  p.setConfig(Object.assign(C.defaultConfig(),{layout:"anoMes", ymStyle:"grade", autoScale:false})); p.render();
  const nov=[...host.querySelectorAll(".ymc")].find(b=>b.title.startsWith("Novembro de 2026"));
  eq("mês soma o calor", nov && nov.title.includes("Vendas: 165"), true);
  p.setConfig(Object.assign(C.defaultConfig(),{layout:"calendario", heatmap:false, autoScale:false})); p.render();
  eq("calor desligado", host.querySelectorAll(".dc.heat").length, 0); }
// ===== Menu suspenso nativo =====
{ const {p,host,calls}=mk({layout:"menu", autoScale:false, todayMode:"fixa", anchorDate:"2026-12-02", presets:["hoje","esteMes","mesPassado"]});
  p.render();
  const s=host.querySelector("select.nd-sel");
  eq("menu existe", !!s, true);
  eq("grupos", [...s.querySelectorAll("optgroup")].map(g=>g.label), ["Atalhos","Anos e meses"]);
  eq("1ª opção", s.options[0].textContent, "Todas as datas");
  const vals=[...s.options].map(o=>o.value);
  eq("anos desc", vals.filter(v=>v.startsWith("y:")), ["y:2026","y:2025","y:2024"]);
  eq("meses de 2026", vals.filter(v=>v.startsWith("m:2026")).length, 12);
  eq("texto do mês com recuo", s.querySelector('option[value="m:2026:10"]').textContent, "\u2003Novembro 2026");
  s.value="m:2026:10"; s.onchange();
  eq("escolher mês filtra", calls.at(-1), {r:"2026-11-01..2026-11-30", n:null, preset:null});
  eq("menu mostra o mês escolhido", host.querySelector("select.nd-sel").value, "m:2026:10");
  const s2=host.querySelector("select.nd-sel"); s2.value="p:esteMes"; s2.onchange();
  eq("atalho", calls.at(-1), {r:"2026-12-01..2026-12-31", n:null, preset:"esteMes"});
  eq("menu mostra atalho", host.querySelector("select.nd-sel").value, "p:esteMes");
  const s3=host.querySelector("select.nd-sel"); s3.value="y:2025"; s3.onchange();
  eq("ano inteiro", calls.at(-1).r, "2025-01-01..2025-12-31");
  p.setRange({start:new Date(2026,10,3), end:new Date(2026,10,9)}); p.render();
  const s4=host.querySelector("select.nd-sel");
  eq("período fora do menu = personalizado", [s4.value, s4.options[0].disabled], ["__custom", true]);
  s4.value=""; s4.onchange();
  eq("Todas as datas limpa", calls.at(-1), {r:null, n:null, preset:null}); }
{ const {p,host}=mk({layout:"menu", autoScale:false, menuQuarters:true, fiscalStart:4, listOrder:"asc", menuPresets:false});
  p.render(); const s=host.querySelector("select.nd-sel");
  eq("sem atalhos", [...s.querySelectorAll("optgroup")].map(g=>g.label), ["Anos fiscais e meses"]);
  eq("1º ano fiscal", s.querySelector('option[value^="y:"]').textContent, "Ano fiscal 2023/24");
  const q=s.querySelector('option[value="q:2025:0"]'); eq("trimestre fiscal", q && q.textContent, "\u20031º trimestre");
  s.value="q:2025:0"; s.onchange();
  eq("trimestre fiscal = abr–jun", `${D.key(p.getRange().start)}..${D.key(p.getRange().end)}`, "2025-04-01..2025-06-30"); }
// ===== Pesquisa =====
{ const {p,host,calls}=mk({layout:"pesquisa", autoScale:false, todayMode:"fixa", anchorDate:"2026-12-02"});
  Object.defineProperty(host.querySelector(".thr"),"clientHeight",{value:200}); Object.defineProperty(host.querySelector(".thr"),"clientWidth",{value:400});
  p.render();
  const type=(txt)=>{ const i=host.querySelector(".srch-i"); i.value=txt; i.dispatchEvent(new window.KeyboardEvent("keydown",{key:"Enter",bubbles:true})); };
  eq("caixa existe", !!host.querySelector(".srch-i"), true);
  eq("sugestões ligadas à caixa", host.querySelector(".srch-i").getAttribute("list"), host.querySelector("datalist").id);
  eq("sugestões têm anos", [...host.querySelectorAll("datalist option")].some(o=>o.value==="2025"), true);
  type("nov 2025");
  eq("Enter filtra o mês", calls.at(-1), {r:"2025-11-01..2025-11-30", n:null, preset:null});
  eq("caixa mantém o texto", host.querySelector(".srch-i").value, "nov 2025");
  eq("retorno mostra o período", host.querySelector(".srch-f").textContent, "Filtrando: 01/11/2025  →  30/11/2025");
  type("01/11 a 15/11/2025");
  eq("intervalo", calls.at(-1).r, "2025-11-01..2025-11-15");
  type("mês passado");
  eq("atalho pelo nome", calls.at(-1), {r:"2026-11-01..2026-11-30", n:null, preset:"mesPassado"});
  const n=calls.length; type("banana");
  eq("erro não filtra", calls.length, n);
  eq("erro aparece", host.querySelector(".srch-f").classList.contains("err"), true);
  eq("texto errado fica na caixa", host.querySelector(".srch-i").value, "banana");
  type("2019");
  eq("fora dos dados avisa", host.querySelector(".srch-f").textContent.startsWith("Sem dados nesse período"), true);
  host.querySelector(".srch-c").click();
  eq("exemplo clicável", calls.at(-1).r, "2025-01-01..2025-12-31");
  p.setRange({start:new Date(2026,0,1), end:new Date(2026,0,31)}); p.render();
  eq("filtro vindo de fora mostra as datas", host.querySelector(".srch-i").value, "01/01/2026  →  31/01/2026");
  host.querySelector(".srch-x").click();
  eq("X limpa o filtro", calls.at(-1), {r:null, n:null, preset:null});
  eq("caixa vazia", host.querySelector(".srch-i").value, ""); }
process.exitCode = bad.length ? 1 : 0;
console.log(`UI  OK=${ok}  FALHAS=${bad.length}`); bad.forEach(b=>console.log("  ✗ "+b));
