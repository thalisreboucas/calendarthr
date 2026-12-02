// Testes do visual (filtros, comparação, mapa de calor) com o Power BI simulado.
// Precisa do jsdom uma vez:  npm i -D jsdom@24
// Rodar na raiz do projeto:  node tests/visual.test.js
const { execFileSync } = require("child_process");
const path = require("path");
const root = path.join(__dirname, "..");
const out = path.join(root, ".tmp", "test-visual");
try { require.resolve("jsdom"); } catch { console.log("jsdom não instalado: rode  npm i -D jsdom@24"); process.exit(0); }
execFileSync(process.execPath, [path.join(root, "node_modules/typescript/bin/tsc"), path.join(root, "src/visual.ts"),
  "--target", "es2022", "--module", "commonjs", "--esModuleInterop", "--skipLibCheck", "--experimentalDecorators", "--outDir", out], { stdio: "inherit" });
const Module = require("module"); const { JSDOM } = require("jsdom");
const dom = new JSDOM("<!doctype html><body></body>");
Object.assign(global, { window: dom.window, document: dom.window.document, HTMLElement: dom.window.HTMLElement, requestAnimationFrame: f=>setTimeout(f,0), cancelAnimationFrame: ()=>{} });
const powerbi = { FilterAction:{merge:0, remove:1}, EditMode:{Default:0, Advanced:1}, DialogAction:{OK:"OK",Cancel:"Cancel",Close:"Close"}, VisualDialogPositionType:{Center:0, RelativeToVisual:1}, visuals:{ValidatorType:{Min:0,Max:1}} };
const v = val => ({ value: val });
const fakeModel = () => ({ appearanceCard:{layout:v(null),estilo:v(null),tema:v(null)}, bgCard:{transparente:v(false)},
  popupCard:{ativo:v(false),conteudo:v(null),meses:v(null),posicao:v(null),largura:v(640),altura:v(460),rotulo:v("")}, configCard:{} });
const orig = Module._load;
Module._load = function(req, parent, isMain){
  if (req.endsWith(".less")) return {};
  if (req === "powerbi-visuals-api") return { __esModule:true, default: powerbi };
  if (req === "powerbi-visuals-utils-formattingmodel") { class C{constructor(){}} ; return { FormattingSettingsService: class { populateFormattingSettingsModel(){ return fakeModel(); } buildFormattingModel(){ return {}; } },
      formattingSettings: { SimpleCard:C, CompositeCard:C, Group:C, Model:C, ItemDropdown:C, ToggleSwitch:C, NumUpDown:C, TextInput:C, TextArea:C, ReadOnlyText:C } }; }
  return orig.apply(this, arguments);
};
const { Visual } = require(path.join(out, "visual.js")); const D = require(path.join(out, "dates.js"));
let ok=0, bad=[]; const eq=(n,g,e)=>{ if(JSON.stringify(g)===JSON.stringify(e)) ok++; else bad.push(`${n}: got ${JSON.stringify(g)} exp ${JSON.stringify(e)}`); };
function make(cfg, heat){
  const applied=[], persisted=[];
  const host = { eventService:{renderingStarted(){},renderingFinished(){},renderingFailed(o,e){console.log("FAIL",e)}},
    applyJsonFilter:(f,o,p,a)=>applied.push({f:f?JSON.parse(JSON.stringify(f)):null,a}), persistProperties:x=>persisted.push(x),
    switchFocusModeState(){}, hostCapabilities:{} };
  const el=document.createElement("div"); document.body.appendChild(el);
  const vis=new Visual({host, element:el});
  const dates=[]; for(let d=new Date(2025,0,1); D.key(d)<="2026-12-31"; d=D.addDays(d,1)) dates.push(new Date(d));
  const values=[{source:{roles:{holiday:true},displayName:"Fer"},values:dates.map(d=>D.key(d)==="2026-11-20"?1:0)}];
  if (heat) values.push({source:{roles:{heat:true},displayName:"Vendas"},values:dates.map((d,i)=>i%3===0?null:i)});
  const dv={ metadata:{objects:{configuracao:{codigo:JSON.stringify(cfg)}}},
    categorical:{categories:[{source:{type:{dateTime:true},queryName:"Calendário.Data",expr:{ref:"Data",source:{entity:"Calendário"}}},values:dates}], values} };
  const upd=(jf)=>vis.update({dataViews:[dv], viewport:{width:900,height:600}, editMode:0, jsonFilters:jf||[], isInFocus:false});
  upd();
  return {vis, applied, persisted, upd};
}
// 1) seleção padrão com comparação configurada -> 2 filtros (principal + comparação)
{ const {applied}=make({defaultPreset:"mesPassado", compareMode:"anterior", compareTable:"Cal Comp", compareColumn:"Data", todayMode:"fixa", anchorDate:"2026-12-02"});
  const last=applied.at(-1).f;
  eq("2 filtros", Array.isArray(last) && last.length, 2);
  eq("alvo principal", last[0].target, {table:"Calendário", column:"Data"});
  eq("alvo comparação", last[1].target, {table:"Cal Comp", column:"Data"});
  const ds=(c)=>D.key(new Date(c.value));
  eq("principal nov", [ds(last[0].conditions[0]), ds(last[0].conditions[1])], ["2026-11-01","2026-12-01"]);
  eq("comparação out", [ds(last[1].conditions[0]), ds(last[1].conditions[1])], ["2026-10-01","2026-11-01"]); }
// 2) sem tabela de comparação -> 1 filtro
{ const {applied}=make({defaultPreset:"mesPassado", compareMode:"anterior", todayMode:"fixa", anchorDate:"2026-12-02"});
  eq("1 filtro", Array.isArray(applied.at(-1).f), false); }
// 3) filtros vindos do relatório: lê o da coluna principal mesmo com a comparação na frente
{ const {vis, upd}=make({compareMode:"anterior", compareTable:"Cal Comp", compareColumn:"Data"});
  const adv=(tb,a,b)=>({target:{table:tb,column:"Data"},filterType:0,logicalOperator:"And",conditions:[{operator:"GreaterThanOrEqual",value:a},{operator:"LessThan",value:b}]});
  upd([adv("Cal Comp","2026-09-01","2026-10-01"), adv("Calendário","2026-10-01","2026-11-01")]);
  const r=vis["picker"].getRange(); eq("lê principal", `${D.key(r.start)}..${D.key(r.end)}`, "2026-10-01..2026-10-31"); }
// 4) mapa de calor lido da medida (nulos ignorados)
{ const {vis}=make({}, true); const hm=vis["data"].heat; eq("calor lido", hm.size > 400 && !hm.has("2025-01-01") && hm.get("2025-01-02")===1, true); eq("nome medida", vis["data"].heatName, "Vendas"); }
// 5) referência fixa + "Últimos N sem hoje" no atalho salvo dinâmico
{ const {vis, applied}=make({todayMode:"fixa", anchorDate:"2026-06-30", includeToday:false, defaultPreset:"ultimos7"});
  const f=applied.at(-1).f; eq("ultimos7 sem hoje na data fixa", [D.key(new Date(f.conditions[0].value)), D.key(new Date(f.conditions[1].value))], ["2026-06-23","2026-06-30"]); }
// 6) comparação salva e restaurada
{ const {vis, persisted}=make({defaultPreset:"mesPassado", todayMode:"fixa", anchorDate:"2026-12-02", showCompare:true, applyMode:"instantaneo"});
  vis["picker"]["setCompareMode"]("anoAnterior");
  const p=persisted.map(x=>x.merge&&x.merge[0].properties.comparacao).filter(Boolean).at(-1);
  eq("comparação salva", JSON.parse(p).m, "anoAnterior"); }
process.exitCode = bad.length ? 1 : 0;
console.log(`VISUAL  OK=${ok}  FALHAS=${bad.length}`); bad.forEach(b=>console.log("  ✗ "+b));
