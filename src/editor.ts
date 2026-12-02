"use strict";

import { CalConfig, COMPARE_MODES, Colors, PRESET_KEYS, PRESET_LABELS, PresetKey, SKINS, THEMES, defaultConfig, mergeConfig } from "./config";
import { Picker, PickerData } from "./picker";
import { h, clear, icon } from "./dom";

type Tab = "layout" | "atalhos" | "analise" | "cores" | "texto" | "json";
type Opt = [string, string];

const TABS: [Tab, string][] = [
    ["layout", "Layout"], ["atalhos", "Atalhos"], ["analise", "Análise"], ["cores", "Cores"], ["texto", "Texto"], ["json", "JSON"]
];

const LAYOUTS: [CalConfig["layout"], string, string][] = [
    ["completo", "Completo", "Atalhos + calendário"],
    ["calendario", "Calendário", "Só o calendário"],
    ["compacto", "Compacto", "Caixas de data que abrem"],
    ["botoes", "Só botões", "Pílulas de período"],
    ["anoMes", "Ano e mês", "Faixa de anos e meses"],
    ["lista", "Lista", "Ano › mês › dia"],
    ["timeline", "Linha do tempo", "Arraste para escolher"],
    ["menu", "Menu suspenso", "Lista nativa que abre por cima"],
    ["pesquisa", "Pesquisa", "Digite ano, mês ou data"]
];

const PREVIEW_SIZES: Record<string, [number, number] | null> = {
    "Livre (arraste o canto)": null,
    "Painel 700 × 420": [700, 420],
    "Quadrado 380 × 420": [380, 420],
    "Faixa 600 × 120": [600, 120],
    "Caixa 320 × 60": [320, 60]
};

/**
 * Editor em tela cheia, no estilo do "Edit" do Deneb.
 * Abre pelo menu "..." do visual > Editar.
 */
export class Editor {
    private root: HTMLElement;
    private draft: CalConfig;
    private saved: string;
    private tab: Tab = "layout";
    private autoApply = false;
    private previewSize = "Livre (arraste o canto)";
    private customSize: [number, number] | null = null;
    private wInput: HTMLInputElement;
    private hInput: HTMLInputElement;
    private sizeSel: HTMLSelectElement;
    private rafId = 0;
    private preview: Picker;
    private previewBox: HTMLElement;
    private pane: HTMLElement;
    private status: HTMLElement;
    private tabBar: HTMLElement;
    private saveTimer: number | undefined;
    private resizeObs: ResizeObserver | null = null;

    constructor(parent: HTMLElement, cfg: CalConfig, data: PickerData, private onSave: (c: CalConfig) => void) {
        this.draft = mergeConfig(JSON.parse(JSON.stringify(cfg)));
        this.saved = JSON.stringify(this.draft);
        this.root = h("div", "ed", undefined, parent);
        this.build();
        this.preview = new Picker(this.previewBox, this.draft, () => { /* prévia não filtra o relatório */ });
        this.preview.setData(data);
        this.sizePreview();
        this.renderPane();
        this.refresh(false);
    }

    public setData(data: PickerData): void {
        this.preview.setData(data);
        this.preview.render();
    }

    /** Atualiza o rascunho quando o valor salvo muda fora do editor. */
    public syncSaved(cfg: CalConfig): void {
        const s = JSON.stringify(cfg);
        if (s === this.saved) return;
        if (JSON.stringify(this.draft) === this.saved) {
            this.draft = mergeConfig(JSON.parse(s));
            this.renderPane();
        }
        this.saved = s;
        this.refresh(false);
    }

    public destroy(): void {
        if (this.saveTimer) window.clearTimeout(this.saveTimer);
        if (this.resizeObs) { this.resizeObs.disconnect(); this.resizeObs = null; }
        cancelAnimationFrame(this.rafId);
        this.root.remove();
    }

    // ---------- Estrutura ----------

    private build(): void {
        const top = h("div", "ed-top", undefined, this.root);
        const brand = h("div", "ed-brand", undefined, top);
        h("span", "ed-logo", "thr", brand);
        h("span", "ed-title", "CALENDAR · EDITOR", brand);
        this.status = h("span", "ed-st", "", top);
        h("div", "sp", undefined, top);

        const auto = h("label", "ed-auto", undefined, top);
        const sw = h("span", "sw" + (this.autoApply ? " on" : ""), undefined, auto);
        h("span", undefined, "Aplicar automaticamente", auto);
        auto.onclick = (e) => {
            e.preventDefault();
            this.autoApply = !this.autoApply;
            sw.classList.toggle("on", this.autoApply);
            if (this.autoApply) this.save();
        };

        const reset = h("button", "ed-tbtn", "Restaurar padrão", top);
        reset.onclick = () => { this.draft = defaultConfig(); this.renderPane(); this.refresh(true); };
        const discard = h("button", "ed-tbtn", "Descartar", top);
        discard.onclick = () => { this.draft = mergeConfig(JSON.parse(this.saved)); this.renderPane(); this.refresh(false); };
        const apply = h("button", "ed-tbtn pri", "Aplicar", top);
        apply.onclick = () => this.save();

        const body = h("div", "ed-body", undefined, this.root);
        const left = h("div", "ed-left", undefined, body);
        this.tabBar = h("div", "ed-tabs", undefined, left);
        TABS.forEach(([id, label]) => {
            const b = h("button", "ed-tab", label, this.tabBar);
            b.dataset.t = id;
            b.onclick = () => { this.tab = id; this.renderPane(); };
        });
        this.pane = h("div", "ed-pane", undefined, left);

        const right = h("div", "ed-right", undefined, body);
        const bar = h("div", "ed-pvbar", undefined, right);
        h("span", "ed-gt", "Pré-visualização", bar);
        h("div", "sp", undefined, bar);
        const sel = h("select", "ed-sel", undefined, bar);
        Object.keys(PREVIEW_SIZES).forEach(k => {
            const o = h("option", undefined, k, sel);
            o.value = k;
        });
        const oc = h("option", undefined, "Personalizado", sel);
        oc.value = "custom";
        this.sizeSel = sel;
        sel.onchange = () => {
            this.previewSize = sel.value;
            if (sel.value !== "custom") this.customSize = null;
            this.sizePreview();
            this.preview.render();
        };
        const dims = h("div", "ed-dims", undefined, bar);
        this.wInput = h("input", "ed-px", undefined, dims);
        h("span", undefined, "×", dims);
        this.hInput = h("input", "ed-px", undefined, dims);
        h("span", "ed-unit", "px", dims);
        [this.wInput, this.hInput].forEach(inp => {
            inp.type = "number";
            inp.min = "60";
            inp.onchange = () => {
                const w = Math.max(60, Number(this.wInput.value) || 0), hh = Math.max(40, Number(this.hInput.value) || 0);
                this.customSize = [w, hh];
                this.previewSize = "custom";
                this.sizeSel.value = "custom";
                this.sizePreview();
                this.preview.render();
            };
            inp.onkeydown = (e) => { if (e.key === "Enter") inp.blur(); };
        });
        const stage = h("div", "ed-stage", undefined, right);
        this.previewBox = h("div", "ed-pv", undefined, stage);
        if (typeof ResizeObserver !== "undefined") {
            this.resizeObs = new ResizeObserver(() => {
                cancelAnimationFrame(this.rafId);
                this.rafId = requestAnimationFrame(() => {
                    this.showDims();
                    if (this.preview) this.preview.render();
                });
            });
            this.resizeObs.observe(this.previewBox);
        }
        h("div", "ed-note", "A prévia não filtra o relatório. Clique em Aplicar para salvar a configuração no visual.", right);
    }

    private showDims(): void {
        if (document.activeElement === this.wInput || document.activeElement === this.hInput) return;
        this.wInput.value = String(Math.round(this.previewBox.clientWidth));
        this.hInput.value = String(Math.round(this.previewBox.clientHeight));
    }

    private sizePreview(): void {
        const s = this.previewSize === "custom" ? this.customSize : PREVIEW_SIZES[this.previewSize];
        this.previewBox.style.width = s ? `${s[0]}px` : "100%";
        this.previewBox.style.height = s ? `${s[1]}px` : "100%";
    }

    private refresh(changed: boolean): void {
        this.preview.setConfig(this.draft);
        this.preview.render();
        const dirty = JSON.stringify(this.draft) !== this.saved;
        this.status.textContent = dirty ? "● Alterações não aplicadas" : "Tudo salvo";
        this.status.classList.toggle("dirty", dirty);
        if (changed && this.autoApply && dirty) {
            if (this.saveTimer) window.clearTimeout(this.saveTimer);
            this.saveTimer = window.setTimeout(() => this.save(), 600);
        }
    }

    private save(): void {
        this.saved = JSON.stringify(this.draft);
        this.onSave(this.draft);
        this.refresh(false);
    }

    private set(mut: (c: CalConfig) => void, rebuild = false): void {
        mut(this.draft);
        if (rebuild) this.renderPane();
        this.refresh(true);
    }

    // ---------- Abas ----------

    private renderPane(): void {
        this.tabBar.querySelectorAll<HTMLElement>(".ed-tab").forEach(b => b.classList.toggle("on", b.dataset.t === this.tab));
        clear(this.pane);
        switch (this.tab) {
            case "layout": this.tabLayout(); break;
            case "atalhos": this.tabPresets(); break;
            case "analise": this.tabAnalysis(); break;
            case "cores": this.tabColors(); break;
            case "texto": this.tabText(); break;
            case "json": this.tabJson(); break;
        }
    }

    private group(title: string): HTMLElement {
        const g = h("div", "ed-grp", undefined, this.pane);
        h("div", "ed-gt", title, g);
        return g;
    }

    private row(g: HTMLElement, label: string, hint?: string): HTMLElement {
        const r = h("div", "ed-row", undefined, g);
        const l = h("div", "ed-lbl", undefined, r);
        h("span", undefined, label, l);
        if (hint) h("small", undefined, hint, l);
        return r;
    }

    private select(g: HTMLElement, label: string, value: string, opts: Opt[], on: (v: string) => void, hint?: string): void {
        const s = h("select", "ed-sel", undefined, this.row(g, label, hint));
        opts.forEach(([v, t]) => { const o = h("option", undefined, t, s); o.value = v; });
        s.value = value;
        s.onchange = () => on(s.value);
    }

    private toggle(g: HTMLElement, label: string, value: boolean, on: (v: boolean) => void, hint?: string): void {
        const r = this.row(g, label, hint);
        const sw = h("span", "sw" + (value ? " on" : ""), undefined, r);
        r.classList.add("click");
        r.onclick = () => { const v = !sw.classList.contains("on"); sw.classList.toggle("on", v); on(v); };
    }

    private text(g: HTMLElement, label: string, value: string, on: (v: string) => void): void {
        const i = h("input", "ed-name ed-txt", undefined, this.row(g, label));
        i.type = "text";
        i.value = value;
        i.onchange = () => on(i.value);
        i.onkeydown = (e) => { if (e.key === "Enter") i.blur(); };
    }

    private number(g: HTMLElement, label: string, value: number, min: number, max: number, on: (v: number) => void): void {
        const r = this.row(g, label);
        const i = h("input", "ed-num", undefined, r);
        i.type = "range"; i.min = String(min); i.max = String(max); i.value = String(value);
        const out = h("span", "ed-val", String(value), r);
        i.oninput = () => { out.textContent = i.value; on(Number(i.value)); };
    }

    private tabLayout(): void {
        const c = this.draft;
        const L = c.layout;
        const is = (...ls: CalConfig["layout"][]) => ls.indexOf(L) >= 0;

        // 1) Tipo de visual: cartões. O resto da aba muda conforme a escolha.
        const gt = this.group("Tipo de visual");
        const tiles = h("div", "ed-tiles", undefined, gt);
        LAYOUTS.forEach(([id, name, desc]) => {
            const t = h("button", "ed-tile" + (id === L ? " on" : ""), undefined, tiles);
            h("strong", undefined, name, t);
            h("span", undefined, desc, t);
            t.onclick = () => this.set(x => { x.layout = id; }, true);
        });

        // 2) Estilo visual (vale para todos)
        const gs = this.group("Estilo visual");
        this.select(gs, "Estilo", c.skin, SKINS.map(x => [x[0], x[1]] as Opt),
            v => this.set(x => { x.skin = v as CalConfig["skin"]; }, true));
        if (c.skin !== "minimal") {
            this.toggle(gs, "Mostrar cabeçalho", c.showHeader, v => this.set(x => { x.showHeader = v; }, true),
                "Some sozinho quando o visual é baixo demais");
            if (c.showHeader) this.text(gs, "Título do cabeçalho", c.title, v => this.set(x => { x.title = v; }));
        }

        // 3) Seleção
        const gsel = this.group("Seleção");
        if (is("lista")) {
            this.toggle(gsel, "Seleção múltipla", c.rangeMode, v => this.set(x => { x.rangeMode = v; }),
                "Desligado: marcar um item desmarca os outros");
        } else if (is("anoMes")) {
            this.toggle(gsel, "Permitir intervalo de meses", c.rangeMode, v => this.set(x => { x.rangeMode = v; }),
                "Shift + clique estende o período");
        } else if (!is("botoes", "menu", "pesquisa")) {
            this.toggle(gsel, "Seleção por intervalo", c.rangeMode, v => this.set(x => { x.rangeMode = v; }, true),
                "Desligado: escolhe uma única data");
        }
        if (is("completo", "calendario", "compacto")) {
            this.select(gsel, "Aplicação do filtro", c.applyMode, [
                ["botao", "Ao clicar em Aplicar"], ["instantaneo", "Instantânea"]
            ], v => this.set(x => { x.applyMode = v as CalConfig["applyMode"]; }));
        }
        if (is("completo", "calendario", "compacto") && c.rangeMode) {
            this.toggle(gsel, "Vários períodos (Ctrl + clique)", c.multiRange, v => this.set(x => { x.multiRange = v; }),
                "Segure Ctrl (ou Cmd) e clique para começar outro período sem perder o atual");
        }
        this.select(gsel, "Seleção inicial", c.defaultPreset,
            [["nenhum", "Nenhuma"], ...PRESET_KEYS.map(k => [k, PRESET_LABELS[k]] as Opt)],
            v => this.set(x => { x.defaultPreset = v as CalConfig["defaultPreset"]; }),
            "Usada quando não há filtro nem medida de seleção padrão");

        // 4) Opções específicas do layout
        if (is("completo", "calendario", "compacto")) {
            const gc = this.group("Calendário");
            this.select(gc, "Meses lado a lado", String(c.months), [["1", "1 mês"], ["2", "2 meses"]],
                v => this.set(x => { x.months = Number(v); }), "O 2º mês só aparece se couber na largura");
            this.toggle(gc, "Semana começa na segunda", c.weekStartsMonday, v => this.set(x => { x.weekStartsMonday = v; }));
            this.toggle(gc, "Fins de semana em cinza", c.dimWeekends, v => this.set(x => { x.dimWeekends = v; }));
            this.toggle(gc, "Destacar feriados", c.showHolidays, v => this.set(x => { x.showHolidays = v; }));
            this.toggle(gc, "Bloquear datas fora dos dados", c.disableOutOfRange, v => this.set(x => { x.disableOutOfRange = v; }));
        }
        if (is("anoMes")) {
            const gy = this.group("Ano e mês");
            this.select(gy, "Formato", c.ymStyle, [
                ["auto", "Automático (grade se houver altura)"], ["grade", "Grade por trimestre"], ["faixa", "Faixa"]
            ], v => this.set(x => { x.ymStyle = v as CalConfig["ymStyle"]; }));
            this.number(gy, "Anos visíveis", c.yearsCount, 1, 9, v => this.set(x => { x.yearsCount = v; }));
            this.select(gy, "Nome dos meses", c.monthLabel, [["completo", "Completo (Janeiro)"], ["tres", "3 letras (Jan)"], ["uma", "1 letra (j)"]],
                v => this.set(x => { x.monthLabel = v as CalConfig["monthLabel"]; }));
            this.toggle(gy, "Bloquear meses fora dos dados", c.disableOutOfRange, v => this.set(x => { x.disableOutOfRange = v; }));
            this.toggle(gy, "Mostrar dica de uso", c.showHint, v => this.set(x => { x.showHint = v; }));
        }
        if (is("timeline")) {
            const gtl = this.group("Linha do tempo");
            this.select(gtl, "Granularidade inicial", c.tlGrain, [
                ["ano", "Ano"], ["trimestre", "Trimestre"], ["mes", "Mês"], ["semana", "Semana"], ["dia", "Dia"]
            ], v => this.set(x => { x.tlGrain = v as CalConfig["tlGrain"]; }));
            this.toggle(gtl, "Seletor de granularidade", c.tlGrains, v => this.set(x => { x.tlGrains = v; }),
                "Botões Ano · Tri · Mês · Sem · Dia no topo");
            this.toggle(gtl, "Fins de semana em cinza (Dia)", c.dimWeekends, v => this.set(x => { x.dimWeekends = v; }));
            this.toggle(gtl, "Bloquear períodos sem dados", c.disableOutOfRange, v => this.set(x => { x.disableOutOfRange = v; }));
        }
        if (is("pesquisa")) {
            const gp = this.group("Pesquisa");
            h("div", "ed-hint", "O usuário digita e aperta Enter. Aceita: 2025 · nov 2025 · 11/2025 · 15/11/2025 · 15/11 · " +
                "01/11 a 15/11/2025 · jan a mar 2025 · 1º tri 2025 · 2º semestre 2025 · 2025/26 (ano fiscal) · " +
                "últimos 30 dias · próximos 2 semanas · nomes dos atalhos (mês passado, ano atual...).", gp);
            this.toggle(gp, "Sugestões ao digitar", c.searchSuggest, v => this.set(x => { x.searchSuggest = v; }),
                "Lista do navegador com atalhos, anos e meses dos dados");
            this.toggle(gp, "Exemplos clicáveis", c.searchExamples, v => this.set(x => { x.searchExamples = v; }),
                "Aparecem embaixo da caixa quando o visual tem altura");
        }
        if (is("menu")) {
            const gm = this.group("Menu suspenso");
            h("div", "ed-hint", "O menu é desenhado pelo navegador e abre por cima do relatório, como a lista suspensa nativa. " +
                "Escolha um item por vez; para marcar vários meses ou dias, use o layout Lista.", gm);
            this.toggle(gm, "Atalhos no topo do menu", c.menuPresets, v => this.set(x => { x.menuPresets = v; }),
                "Quais aparecem: aba Atalhos");
            this.toggle(gm, "Trimestres", c.menuQuarters, v => this.set(x => { x.menuQuarters = v; }),
                "Ano › trimestre › mês. Segue o início do ano fiscal");
            this.select(gm, "Ordem", c.listOrder, [["desc", "Mais recente primeiro"], ["asc", "Mais antigo primeiro"]],
                v => this.set(x => { x.listOrder = v as CalConfig["listOrder"]; }));
            this.number(gm, "Tamanho do menu (%)", c.nativeZoom, 100, 180, v => this.set(x => { x.nativeZoom = v; }));
        }
        if (is("lista")) {
            const gl = this.group("Lista");
            this.select(gl, "Níveis", c.listDepth, [["dia", "Ano › Mês › Dia"], ["mes", "Ano › Mês"]],
                v => this.set(x => { x.listDepth = v as CalConfig["listDepth"]; }));
            this.select(gl, "Ordem", c.listOrder, [["desc", "Mais recente primeiro"], ["asc", "Mais antigo primeiro"]],
                v => this.set(x => { x.listOrder = v as CalConfig["listOrder"]; }));
            this.toggle(gl, "Lista suspensa", c.listDropdown, v => this.set(x => { x.listDropdown = v; }, true),
                "Mostra uma caixa com o resumo; a lista abre ao clicar");
            if (c.listDropdown) {
                this.toggle(gl, "Menus nativos (abrem fora do visual)", c.listNative, v => this.set(x => { x.listNative = v; }, true),
                    "Menus Ano › Mês do navegador, por cima do relatório. Escolha única; desligue para marcar meses ou dias soltos.");
                if (c.listNative) this.number(gl, "Tamanho dos menus nativos (%)", c.nativeZoom, 100, 180, v => this.set(x => { x.nativeZoom = v; }));
            }
            this.toggle(gl, "Linha \"Selecionar tudo\"", c.listSelectAll, v => this.set(x => { x.listSelectAll = v; }));
            this.toggle(gl, "Pesquisa", c.listSearch, v => this.set(x => { x.listSearch = v; }));
            this.toggle(gl, "Mostrar contagem (n)", c.listCounts, v => this.set(x => { x.listCounts = v; }));
            this.toggle(gl, "Sublinhar feriados", c.showHolidays, v => this.set(x => { x.showHolidays = v; }));
        }

        // 5) Elementos visíveis (cada layout tem os seus)
        const ge = this.group("Elementos");
        if (is("completo", "calendario")) {
            this.toggle(ge, "Barra de ações", c.showActions, v => this.set(x => { x.showActions = v; }, true), "Ir para hoje · Limpar · Aplicar");
            if (c.showActions) this.toggle(ge, "Botão \"Ir para hoje\"", c.showTodayButton, v => this.set(x => { x.showTodayButton = v; }));
            this.toggle(ge, "Caixas de data", c.showInputs, v => this.set(x => { x.showInputs = v; }));
        }
        if (is("compacto")) {
            this.toggle(ge, "Calendário nativo (abre fora do visual)", c.compactNative, v => this.set(x => { x.compactNative = v; }, true),
                "Usa o calendário do navegador, que passa por cima do relatório. Desligado: abre o calendário thr no modal.");
            if (!c.compactNative) this.toggle(ge, "Botão \"Ir para hoje\"", c.showTodayButton, v => this.set(x => { x.showTodayButton = v; }));
            if (c.compactNative) this.number(ge, "Tamanho do calendário nativo (%)", c.nativeZoom, 100, 180, v => this.set(x => { x.nativeZoom = v; }));
        }
        if (is("completo")) {
            this.toggle(ge, "Chave \"Intervalo de datas\"", c.showRangeToggle, v => this.set(x => { x.showRangeToggle = v; }));
            this.toggle(ge, "Campos \"N dias\"", c.showNDays, v => this.set(x => { x.showNDays = v; }));
        }
        if (is("botoes")) {
            this.toggle(ge, "Mostrar período selecionado", c.showInputs, v => this.set(x => { x.showInputs = v; }),
                "Texto embaixo dos botões");
        }
        if (!is("botoes", "menu", "pesquisa")) {
            this.toggle(ge, "Botões em pílula", c.showPills, v => this.set(x => { x.showPills = v; }, true),
                "Quais botões aparecem: aba Atalhos");
            if (c.showPills && is("completo", "calendario")) {
                this.select(ge, "Posição das pílulas", c.pillsPosition, [["topo", "Acima do calendário"], ["base", "Abaixo do calendário"]],
                    v => this.set(x => { x.pillsPosition = v as CalConfig["pillsPosition"]; }));
            }
        }

        // 6) Datas (vale para todos)
        const g2 = this.group("Datas");
        this.select(g2, "Referência de \"hoje\"", c.todayMode, [
            ["sistema", "Data do computador"], ["maxData", "Última data dos dados"],
            ["minData", "Primeira data dos dados"], ["fixa", "Data fixa"]
        ], v => this.set(x => { x.todayMode = v as CalConfig["todayMode"]; }, true),
            "Base de Hoje, Este Mês, Últimos N etc. Data fixa serve para relatórios de fechamento");
        if (c.todayMode === "fixa") {
            const di = h("input", "ed-name ed-txt", undefined, this.row(g2, "Data de referência"));
            di.type = "date";
            di.value = c.anchorDate;
            di.onchange = () => this.set(x => { x.anchorDate = di.value; });
        }
        this.toggle(g2, "\"Últimos N\" incluem hoje", c.includeToday, v => this.set(x => { x.includeToday = v; }),
            "Desligado: Últimos 7 dias termina ontem (dia ainda incompleto fica de fora)");
        this.toggle(g2, "Completar o período atual", c.completeCurrent, v => this.set(x => { x.completeCurrent = v; }),
            "Últimos 3 meses = mês atual inteiro + 2 anteriores (padrão do Tableau). Vale para meses, semanas e anos");
        this.select(g2, "Numeração da semana", c.weekStandard, [
            ["simples", "Simples (S1 contém 1º de janeiro)"], ["iso", "ISO 8601 (segunda a domingo)"]
        ], v => this.set(x => { x.weekStandard = v as CalConfig["weekStandard"]; }),
            "Usada na linha do tempo por semana. ISO é o padrão europeu");
        if (!is("anoMes")) {
            this.select(g2, "Formato", c.dateFormat, [
                ["dd/MM/yyyy", "31/12/2026"], ["MM/dd/yyyy", "12/31/2026"], ["yyyy-MM-dd", "2026-12-31"], ["dd.MM.yyyy", "31.12.2026"]
            ], v => this.set(x => { x.dateFormat = v; }));
        }
        this.select(g2, "Início do ano fiscal", String(c.fiscalStart),
            ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"]
                .map((n, i) => [String(i + 1), n] as Opt),
            v => this.set(x => { x.fiscalStart = Number(v); }),
            "Vale para Ano Atual, Ano Passado, Trimestre, Semestre e Ano até hoje");
        this.toggle(g2, "Atalhos dinâmicos", c.dynamicPresets, v => this.set(x => { x.dynamicPresets = v; }),
            "\"Este Mês\" salvo vira o mês atual ao reabrir o relatório");
        this.toggle(g2, "Só dias úteis (padrão)", c.bizOnly, v => this.set(x => { x.bizOnly = v; }),
            "Filtra sem sábados, domingos e feriados");
        this.toggle(g2, "Chave \"Dias úteis\" visível", c.showBizToggle, v => this.set(x => { x.showBizToggle = v; }),
            is("completo") ? "No painel lateral" : "No cabeçalho");
    }

    /** Comparação e mapa de calor (versão 1.2). */
    private tabAnalysis(): void {
        const c = this.draft;
        const L = c.layout;
        if (L !== "lista" && L !== "compacto") {
            const g = this.group("Comparação de períodos");
            this.toggle(g, "Mostrar \"Comparar com\"", c.showCompare, v => this.set(x => { x.showCompare = v; }, true),
                "O usuário escolhe: período anterior, ano anterior ou personalizado");
            this.select(g, "Comparação padrão", c.compareMode, COMPARE_MODES.map(x => [x[0], x[1]] as [string, string]),
                v => this.set(x => { x.compareMode = v as CalConfig["compareMode"]; }));
            this.text(g, "Tabela de datas da comparação", c.compareTable, v => this.set(x => { x.compareTable = v.trim(); }));
            this.text(g, "Coluna de data da comparação", c.compareColumn, v => this.set(x => { x.compareColumn = v.trim(); }));
            h("div", "ed-hint", "Crie uma 2ª tabela de datas SEM relacionamento (ex.: 'Calendário Comparação'[Data]). " +
                "O visual filtra essa tabela com o período de comparação; as medidas usam TREATAS para ler esse filtro. " +
                "Sem tabela, a comparação aparece só no calendário.", g);
        }
        if (L !== "lista" && L !== "botoes") {
            const g2 = this.group("Mapa de calor");
            this.toggle(g2, "Colorir pela medida", c.heatmap, v => this.set(x => { x.heatmap = v; }),
                "Arraste uma medida para o campo \"Mapa de calor\". Dias, meses e unidades da linha do tempo ganham cor pela intensidade");
        }
    }

    private tabPresets(): void {
        const c = this.draft;
        const g0 = this.group("Formato dos botões");
        this.sample(g0);
        this.select(g0, "Formato", c.pillShape, [["pill", "Pílula"], ["rounded", "Arredondado"], ["square", "Reto"]],
            v => this.set(x => { x.pillShape = v as CalConfig["pillShape"]; }, true));
        this.select(g0, "Estilo", c.btnStyle, [["segmentado", "Segmentado (trilho)"], ["contorno", "Contorno"], ["suave", "Fundo suave"], ["semFundo", "Sem fundo"]],
            v => this.set(x => { x.btnStyle = v as CalConfig["btnStyle"]; }, true));
        this.select(g0, "Alinhamento", c.pillsAlign, [["esquerda", "Esquerda"], ["centro", "Centro"], ["direita", "Direita"]],
            v => this.set(x => { x.pillsAlign = v as CalConfig["pillsAlign"]; }, true));
        const g1 = this.group("Ao selecionar");
        this.toggle(g1, "Preencher fundo", c.selFill, v => this.set(x => { x.selFill = v; }, true));
        this.toggle(g1, "Negrito", c.selBold, v => this.set(x => { x.selBold = v; }, true));
        this.toggle(g1, "Sublinhado", c.selUnderline, v => this.set(x => { x.selUnderline = v; }, true));
        this.toggle(g1, "Borda destacada", c.selBorder, v => this.set(x => { x.selBorder = v; }, true),
            "Vale para pílulas, painel lateral e meses do layout Ano e mês");
        const L = c.layout;
        if (L === "completo" || L === "compacto" || L === "menu") this.presetList(L === "menu" ? "Atalhos do menu" : "Painel lateral", "presets");
        if (c.showPills || L === "botoes") this.presetList(L === "botoes" ? "Botões" : "Botões em pílula", "pills");
        else h("div", "ed-hint", "As pílulas estão desligadas. Ligue em Layout › Elementos › Botões em pílula.", this.pane);
    }

    /** Amostra ao vivo do estilo dos botões. */
    private sample(g: HTMLElement): void {
        const c = this.draft;
        const box = h("div", "ed-sample", undefined, g);
        const cls = ["thr", `btn-${c.btnStyle}`];
        if (c.selFill) cls.push("sel-fill");
        if (c.selBold) cls.push("sel-bold");
        if (c.selUnderline) cls.push("sel-under");
        if (c.selBorder) cls.push("sel-border");
        const t = h("div", cls.join(" "), undefined, box);
        const cs = c.colors, st = t.style;
        st.setProperty("--p", cs.primary); st.setProperty("--ps", cs.primarySoft); st.setProperty("--op", cs.onPrimary);
        st.setProperty("--bg", cs.background); st.setProperty("--sf", cs.surface); st.setProperty("--tx", cs.text);
        st.setProperty("--bd", cs.border); st.setProperty("--mu", cs.muted); st.setProperty("--r", `${c.radius}px`);
        st.setProperty("--ff", `"${c.fontFamily}", "Segoe UI", sans-serif`);
        st.fontSize = "12px";
        st.background = cs.background;
        st.padding = "10px";
        st.borderRadius = "8px";
        const row = h("div", `pills-row a-${c.pillsAlign}`, undefined, t);
        const track = h("div", `pills s-${c.pillShape}`, undefined, row);
        ["Ano Passado", "Ano Atual", "Mês Atual"].forEach((l, i) => h("button", `pill s-${c.pillShape}` + (i === 1 ? " on" : ""), l, track));
    }

    private presetList(title: string, prop: "presets" | "pills"): void {
        const g = this.group(title);
        const list = this.draft[prop];
        const ordered: PresetKey[] = [...list, ...PRESET_KEYS.filter(k => list.indexOf(k) < 0)];
        ordered.forEach(k => {
            const on = list.indexOf(k) >= 0;
            const li = h("div", "ed-li" + (on ? "" : " off"), undefined, g);
            const cb = h("input", undefined, undefined, li);
            cb.type = "checkbox";
            cb.checked = on;
            cb.onchange = () => this.set(x => {
                x[prop] = cb.checked ? [...x[prop], k] : x[prop].filter(p => p !== k);
            }, true);
            const name = h("input", "ed-name", undefined, li);
            name.type = "text";
            name.value = this.draft.labels[k] || PRESET_LABELS[k];
            name.title = `Rótulo de "${PRESET_LABELS[k]}"`;
            name.onchange = () => this.set(x => {
                const v = name.value.trim();
                if (!v || v === PRESET_LABELS[k]) delete x.labels[k]; else x.labels[k] = v;
            }, true);
            if (on) {
                const idx = list.indexOf(k);
                const up = h("button", "ed-mv", undefined, li);
                up.appendChild(icon("up")); up.title = "Subir"; up.disabled = idx === 0;
                up.onclick = () => this.set(x => { const a = x[prop]; [a[idx - 1], a[idx]] = [a[idx], a[idx - 1]]; }, true);
                const dn = h("button", "ed-mv", undefined, li);
                dn.appendChild(icon("down")); dn.title = "Descer"; dn.disabled = idx === list.length - 1;
                dn.onclick = () => this.set(x => { const a = x[prop]; [a[idx + 1], a[idx]] = [a[idx], a[idx + 1]]; }, true);
            }
        });
    }

    private tabColors(): void {
        const g = this.group("Temas prontos");
        const themes = h("div", "ed-themes", undefined, g);
        Object.keys(THEMES).forEach(id => {
            const t = THEMES[id];
            const b = h("button", "ed-theme", undefined, themes);
            const sw = h("span", "ed-swatch", undefined, b);
            [t.colors.background, t.colors.primary, t.colors.text].forEach(col => {
                const dot = h("i", undefined, undefined, sw);
                dot.style.background = col;
            });
            h("span", undefined, t.name, b);
            b.onclick = () => this.set(x => { x.colors = { ...t.colors }; }, true);
        });

        const g1 = this.group("Fundo");
        this.toggle(g1, "Fundo transparente", this.draft.transparentBg, v => this.set(x => { x.transparentBg = v; }),
            "Remove o fundo do cartão (o modal suspenso continua com fundo)");

        const g2 = this.group("Cores");
        const names: [keyof Colors, string][] = [
            ["primary", "Destaque (seleção)"], ["primarySoft", "Intervalo / hover"], ["onPrimary", "Texto sobre o destaque"],
            ["background", "Fundo"], ["surface", "Painel lateral"], ["text", "Texto"],
            ["muted", "Texto secundário"], ["border", "Bordas"], ["holiday", "Feriados"], ["compare", "Período de comparação"], ["heat", "Mapa de calor"]
        ];
        names.forEach(([k, label]) => {
            const r = this.row(g2, label);
            const wrap = h("div", "ed-col", undefined, r);
            const pick = h("input", undefined, undefined, wrap);
            pick.type = "color";
            pick.value = this.draft.colors[k];
            const txt = h("input", "ed-hex", undefined, wrap);
            txt.type = "text";
            txt.value = this.draft.colors[k];
            pick.oninput = () => { txt.value = pick.value; this.set(x => { x.colors[k] = pick.value; }); };
            txt.onchange = () => {
                if (/^#[0-9a-fA-F]{3,8}$/.test(txt.value.trim())) {
                    pick.value = txt.value.trim();
                    this.set(x => { x.colors[k] = txt.value.trim(); });
                } else txt.value = this.draft.colors[k];
            };
        });
    }

    private tabText(): void {
        const c = this.draft;
        const g = this.group("Tipografia");
        this.select(g, "Fonte", c.fontFamily, [
            ["Montserrat", "Montserrat"], ["Poppins", "Poppins"], ["Segoe UI", "Segoe UI"], ["Inter", "Inter"], ["Roboto", "Roboto"],
            ["DIN", "DIN"], ["Arial", "Arial"], ["Calibri", "Calibri"], ["Verdana", "Verdana"]
        ], v => this.set(x => { x.fontFamily = v; }));
        this.number(g, "Tamanho base do texto", c.fontSize, 9, 22, v => this.set(x => { x.fontSize = v; }));
        const ga = this.group("Tamanho dinâmico");
        this.toggle(ga, "Ajustar ao tamanho do visual", c.autoScale, v => this.set(x => { x.autoScale = v; }),
            "Texto, botões e calendário crescem ou encolhem com a largura e altura em px");
        this.number(ga, "Ampliação máxima (%)", Math.round(c.maxScale * 100), 100, 300, v => this.set(x => { x.maxScale = v / 100; }));
        const g2 = this.group("Forma");
        this.number(g2, "Arredondamento dos cantos", c.radius, 0, 20, v => this.set(x => { x.radius = v; }));
    }

    private tabJson(): void {
        const g = h("div", "ed-jsonwrap", undefined, this.pane);
        const bar = h("div", "ed-jbar", undefined, g);
        h("span", "ed-gt", "Configuração (JSON)", bar);
        h("div", "sp", undefined, bar);
        const fmt = h("button", "ed-sbtn", "Formatar", bar);
        const copy = h("button", "ed-sbtn", "Copiar", bar);
        const ta = h("textarea", "ed-json", undefined, g);
        ta.spellcheck = false;
        ta.value = JSON.stringify(this.draft, null, 2);
        const err = h("div", "ed-err", "", g);
        ta.oninput = () => {
            try {
                const parsed = JSON.parse(ta.value);
                this.draft = mergeConfig(parsed);
                err.textContent = "";
                ta.classList.remove("bad");
                this.refresh(true);
            } catch (e) {
                err.textContent = "JSON inválido: " + (e as Error).message;
                ta.classList.add("bad");
            }
        };
        ta.onkeydown = (e) => {
            if (e.key === "Tab") {
                e.preventDefault();
                const s = ta.selectionStart;
                ta.value = ta.value.slice(0, s) + "  " + ta.value.slice(ta.selectionEnd);
                ta.selectionStart = ta.selectionEnd = s + 2;
            }
        };
        fmt.onclick = () => { ta.value = JSON.stringify(this.draft, null, 2); err.textContent = ""; ta.classList.remove("bad"); };
        copy.onclick = () => { ta.select(); void navigator.clipboard?.writeText(ta.value).catch(() => undefined); };
    }
}
