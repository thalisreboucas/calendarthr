"use strict";

import { CalConfig, COMPARE_MODES, CompareMode, Grain, PresetKey, presetLabel } from "./config";
import * as D from "./dates";
import { h, clear, icon, iconButton } from "./dom";
import { SEARCH_EXAMPLES, parseSearch, searchSuggestions } from "./search";

export interface PickerData {
    min: Date | null;
    max: Date | null;
    holidays: Set<string>;
    /** Todas as datas existentes nos dados (yyyy-mm-dd), em ordem crescente. */
    keys: string[];
    /** Valor da medida do mapa de calor por data (yyyy-mm-dd). */
    heat?: Map<string, number>;
    /** Nome da medida do mapa de calor (para a dica). */
    heatName?: string;
}

/** Contador para ids únicos (lista de sugestões da pesquisa). */
let dlSeq = 0;

/** Data usada como "hoje" (sistema, primeira/última data dos dados ou data fixa). */
export function refDate(cfg: CalConfig, data: PickerData): Date {
    switch (cfg.todayMode) {
        case "maxData": return data.max || D.today();
        case "minData": return data.min || D.today();
        case "fixa": return D.toDate(cfg.anchorDate) || D.today();
        default: return D.today();
    }
}

/** Opções dos períodos relativos vindas da configuração. */
export function relOpts(cfg: CalConfig): D.RelOpts {
    return {
        includeToday: cfg.includeToday, completeCurrent: cfg.completeCurrent,
        monday: cfg.weekStartsMonday, fsm: Math.max(0, (cfg.fiscalStart || 1) - 1)
    };
}

/** Estado da seleção trocado com a janela suspensa e o modo foco (datas em yyyy-mm-dd). */
export interface PickerState {
    start: string | null;
    end: string | null;
    days: string[] | null;
    preset: string | null;
    biz: boolean;
    cmp: CompareMode;
    cmpStart: string | null;
    cmpEnd: string | null;
}

/**
 * days vem preenchido quando a seleção não é contínua (lista ou só dias úteis).
 * preset é o atalho usado (ex.: "esteMes", "nBack:30"), para recalcular ao reabrir o relatório.
 */
export type ApplyFn = (r: D.Range | null, days?: Date[], preset?: string | null) => void;

/**
 * Componente de seleção de datas. Usado no relatório e na prévia do editor.
 */
export class Picker {
    public readonly root: HTMLElement;
    private cfg: CalConfig;
    private data: PickerData = { min: null, max: null, holidays: new Set(), keys: [] };
    private listSel = new Set<string>();
    private expanded = new Set<string>();
    private expandInit = false;
    private searchOpen = false;
    private query = "";
    private ddOpen = false;
    private onApply: ApplyFn;

    private start: Date | null = null;
    private end: Date | null = null;
    private activePreset: string | null = null;
    private rangeOverride: boolean | null = null;
    private bizOverride: boolean | null = null;
    /** Períodos adicionais (Ctrl + clique). O período em edição continua em start/end. */
    private extras: D.Range[] = [];
    private cmpMode: CompareMode | null = null;
    private cmpCustom: D.Range | null = null;
    /** Modo personalizado: os cliques escolhem o período de comparação. */
    private editCmp = false;
    private cmpPending: Date | null = null;
    private heatPrefix: { keys: string[]; sums: number[]; min: number; max: number } | null = null;
    /** Layout Pesquisa: último texto aplicado, a seleção que ele gerou e a mensagem de retorno. */
    private searchText = "";
    private searchSel = "";
    private searchMsg = "";
    private searchErr = false;
    private readonly dlId = "thr-dl-" + (++dlSeq);

    private viewY: number;
    private viewM: number;
    private overlay: "none" | "month" | "year" = "none";
    private yearBase: number;
    private compactOpen = false;
    private monthAnchor: Date | null = null;
    private yrStart: number | null = null;
    private grainOverride: Grain | null = null;
    private tlScrollPending = true;
    private tlDrag: { a: number; b: number } | null = null;
    private nBack = "";
    private nFwd = "";
    private nBackUnit: D.Unit = "d";
    private nFwdUnit: D.Unit = "d";
    private mount: HTMLElement;
    private fs = 13;
    /** Se definido, o layout Compacto chama isto em vez de abrir o calendário dentro da área do visual. */
    public onExpand: (() => void) | null = null;
    private actionsVisible = true;

    constructor(parent: HTMLElement, cfg: CalConfig, onApply: ApplyFn) {
        this.root = h("div", "thr", undefined, parent);
        this.cfg = cfg;
        this.onApply = onApply;
        const t = D.today();
        this.viewY = t.getFullYear();
        this.viewM = t.getMonth();
        this.yearBase = this.viewY - 5;
        this.mount = this.root;
    }

    // ---------- API ----------

    public setActivePreset(p: string | null): void {
        if (p && p.indexOf(":") > 0) {
            const [k, n, u] = p.split(":");
            if (k === "nBack") { this.nBack = n; if (u) this.nBackUnit = u as D.Unit; }
            if (k === "nFwd") { this.nFwd = n; if (u) this.nFwdUnit = u as D.Unit; }
            this.activePreset = k;
        } else {
            this.activePreset = p;
        }
    }

    public setConfig(cfg: CalConfig): void {
        if (this.cfg.bizOnly !== cfg.bizOnly) this.bizOverride = null;
        if (this.cfg.rangeMode !== cfg.rangeMode) this.rangeOverride = null;
        if (this.cfg.compareMode !== cfg.compareMode) this.cmpMode = null;
        this.cfg = cfg;
    }

    public setData(d: PickerData): void {
        const firstData = !this.data.max && d.max;
        this.data = d;
        this.buildHeat();
        if (firstData && !this.start) this.goTo(this.todayRef());
    }

    /** Seleção atual. Com vários períodos, devolve do primeiro ao último dia. */
    public getRange(): D.Range | null {
        if (!this.start) return null;
        let s = this.start, e = this.end || this.start;
        this.extras.forEach(x => {
            if (D.key(x.start) < D.key(s)) s = x.start;
            if (D.key(x.end) > D.key(e)) e = x.end;
        });
        return { start: s, end: e };
    }

    /** Todos os períodos selecionados (o principal e os adicionados com Ctrl + clique). */
    public getRanges(): D.Range[] {
        if (!this.start) return [];
        return [...this.extras, { start: this.start, end: this.end || this.start }];
    }

    // ---------- Comparação ----------

    public compareMode(): CompareMode {
        return this.cmpMode !== null ? this.cmpMode : this.cfg.compareMode;
    }

    /** Período de comparação calculado a partir da seleção atual. */
    public getCompare(): D.Range | null {
        const r = this.getRange();
        if (!r) return null;
        switch (this.compareMode()) {
            case "anterior": return D.previousPeriod(r);
            case "anoAnterior": return D.sameLastYear(r);
            case "personalizado": return this.cmpCustom;
            default: return null;
        }
    }

    public setCompareState(mode: CompareMode | null | undefined, custom: D.Range | null): void {
        this.cmpMode = mode && mode !== this.cfg.compareMode ? mode : null;
        this.cmpCustom = custom;
    }

    private setCompareMode(m: CompareMode): void {
        this.cmpMode = m === this.cfg.compareMode ? null : m;
        this.editCmp = m === "personalizado" && !this.cmpCustom;
        this.cmpPending = null;
        this.applyOrRender();
    }

    private applyOrRender(): void {
        if (this.start && this.end && this.immediate()) this.commit(); else this.render();
    }

    // ---------- Mapa de calor ----------

    /** Soma acumulada da medida por data, para somar qualquer período com duas buscas. */
    private buildHeat(): void {
        const h0 = this.data.heat;
        if (!h0 || !h0.size) { this.heatPrefix = null; return; }
        const keys = [...h0.keys()].sort();
        const sums: number[] = [0];
        let min = Infinity, max = -Infinity;
        keys.forEach(k => {
            const v = h0.get(k) || 0;
            sums.push(sums[sums.length - 1] + v);
            if (v < min) min = v;
            if (v > max) max = v;
        });
        this.heatPrefix = { keys, sums, min, max };
    }

    private heatOn(): boolean {
        return this.cfg.heatmap && !!this.heatPrefix;
    }

    private lowerBound(keys: string[], k: string): number {
        let lo = 0, hi = keys.length;
        while (lo < hi) { const mid = (lo + hi) >> 1; if (keys[mid] < k) lo = mid + 1; else hi = mid; }
        return lo;
    }

    private heatSum(sk: string, ek: string): number | null {
        const hp = this.heatPrefix;
        if (!hp) return null;
        const i = this.lowerBound(hp.keys, sk), j = this.lowerBound(hp.keys, ek + "~");
        return j > i ? hp.sums[j] - hp.sums[i] : null;
    }

    /** Pinta o elemento conforme o valor (escala min–max do conjunto de valores comparáveis). */
    private paintHeat(el: HTMLElement, v: number | null, lo: number, hi: number): void {
        if (v === null) return;
        const k = hi > lo ? (v - lo) / (hi - lo) : 1;
        const pct = Math.round(12 + 78 * Math.max(0, Math.min(1, k)));
        el.classList.add("heat");
        if (pct >= 60) el.classList.add("heat-hi");
        el.style.setProperty("--heat", `${pct}%`);
        const label = this.data.heatName || "Valor";
        el.title = (el.title ? el.title + " · " : "") + `${label}: ${v.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}`;
    }

    /** Define a seleção vinda de fora (filtro salvo, seleção padrão). */
    public setRange(r: D.Range | null): void {
        if (D.sameRange(r, this.getRange()) && (!r || this.end)) return;
        this.start = r ? r.start : null;
        this.end = r ? r.end : null;
        this.extras = [];
        this.activePreset = null;
        this.syncListFromRange();
        this.tlScrollPending = true;
        if (r) this.goTo(r.start);
    }

    /** Seleção não contínua (vinda de um filtro de lista salvo). */
    public setDays(keys: string[]): void {
        this.listSel = new Set(keys.filter(k => !!D.toDate(k)));
        const sorted = [...this.listSel].sort();
        this.extras = [];
        this.start = sorted.length ? D.toDate(sorted[0]) : null;
        this.end = sorted.length ? D.toDate(sorted[sorted.length - 1]) : null;
        // Trechos contínuos viram períodos separados no calendário (até 60; acima disso mostra só o intervalo).
        const runs = this.runs(sorted);
        if (runs.length > 1 && runs.length <= 60) {
            const last = runs.pop() as D.Range;
            this.extras = runs;
            this.start = last.start;
            this.end = last.end;
        }
        if (sorted.length) this.goTo(D.toDate(sorted[0]) as Date);
    }

    /** Agrupa datas ordenadas em trechos contínuos (pela sequência das datas dos dados). */
    private runs(sorted: string[]): D.Range[] {
        const out: D.Range[] = [];
        const idx = new Map<string, number>();
        this.data.keys.forEach((k, i) => idx.set(k, i));
        let a: string | null = null, prev: string | null = null;
        const push = () => {
            const s = a ? D.toDate(a) : null, e = prev ? D.toDate(prev) : null;
            if (s && e) out.push({ start: s, end: e });
        };
        sorted.forEach(k => {
            const contiguous = prev !== null && (idx.has(k) && idx.has(prev)
                ? (idx.get(k) as number) === (idx.get(prev) as number) + 1
                : D.key(D.addDays(D.toDate(prev) as Date, 1)) === k);
            if (!contiguous) { if (a) push(); a = k; }
            prev = k;
        });
        if (a) push();
        return out;
    }

    private syncListFromRange(): void {
        this.listSel.clear();
        this.getRanges().forEach(r => {
            const sk = D.key(r.start), ek = D.key(r.end);
            this.data.keys.forEach(k => { if (k >= sk && k <= ek) this.listSel.add(k); });
        });
    }

    /** Dias de todos os períodos (quando há mais de um). */
    private multiDays(): Date[] {
        const set = new Set<string>();
        this.getRanges().forEach(r => {
            const sk = D.key(r.start), ek = D.key(r.end);
            if (this.data.keys.length) this.data.keys.forEach(k => { if (k >= sk && k <= ek) set.add(k); });
            else for (let d = r.start; D.key(d) <= ek; d = D.addDays(d, 1)) set.add(D.key(d));
        });
        return [...set].sort().map(k => D.toDate(k)).filter((d): d is Date => !!d);
    }

    /** Estado atual do "Só dias úteis" (configuração ou chave clicada pelo usuário). */
    public isBizOnly(): boolean {
        return this.bizOnly();
    }

    /** Define o "Só dias úteis" vindo de fora (janela suspensa / modo foco). */
    public setBizOnly(on: boolean): void {
        this.bizOverride = on === this.cfg.bizOnly ? null : on;
    }

    /** Seleção atual em texto (para enviar à janela pop-up). */
    public getState(): PickerState {
        const r = this.getRange();
        const sel = this.data.keys.filter(k => this.listSel.has(k));
        let days: string[] | null = null;
        if (sel.length) {
            const i0 = this.data.keys.indexOf(sel[0]), i1 = this.data.keys.indexOf(sel[sel.length - 1]);
            if (i1 - i0 + 1 !== sel.length) days = sel;
        }
        const preset = this.activePreset === "nBack" ? `nBack:${this.nBack}:${this.nBackUnit}`
            : this.activePreset === "nFwd" ? `nFwd:${this.nFwd}:${this.nFwdUnit}` : this.activePreset;
        const c = this.cmpCustom;
        return {
            start: r ? D.key(r.start) : null, end: r ? D.key(r.end) : null, days, preset, biz: this.bizOnly(),
            cmp: this.compareMode(), cmpStart: c ? D.key(c.start) : null, cmpEnd: c ? D.key(c.end) : null
        };
    }

    /** Modo suspenso: botão com ícone de calendário; o clique abre a janela do Power BI. */
    /**
     * size = viewport informado pelo Power BI. No Service a medida do DOM pode vir errada
     * na hora do desenho, então o tamanho oficial tem prioridade.
     */
    public renderTrigger(label: string, note: string, onOpen: () => void, size?: { width: number; height: number }): void {
        this.applyVars();
        clear(this.root);
        this.mount = this.root;
        const H = (size && size.height) || this.root.clientHeight || 44;
        const W = (size && size.width) || this.root.clientWidth || 260;
        const base = this.cfg.fontSize;
        const noteH = note ? 30 : 0;
        const btnH = Math.max(24, Math.min(H - 4 - noteH, 64));
        // Letra proporcional à altura do botão e limitada pela largura e pelo tamanho base.
        const fit = Math.min(btnH / 2.6, W / 18);
        this.fs = this.cfg.autoScale ? Math.max(base * 0.8, Math.min(base * 1.6, fit)) : base;
        this.root.style.fontSize = `${this.fs.toFixed(2)}px`;
        const wrap = h("div", "flt-wrap", undefined, this.root);
        const bt = h("button", "flt-trg", undefined, wrap);
        bt.style.height = `${Math.round(btnH)}px`;
        const ic = h("span", "flt-ic", undefined, bt);
        ic.appendChild(icon("cal"));
        const r = this.getRange();
        const sum = this.listSel.size ? this.listSummary() : (r ? this.rangeText(r) : "");
        h("span", "flt-txt" + (sum ? "" : " ph"), sum || label || "Selecionar período", bt);
        bt.appendChild(icon("down"));
        bt.title = "Abrir calendário";
        bt.onclick = () => onOpen();
        if (note) h("div", "flt-note", note, wrap);
    }

    public showMessage(msg: string): void {
        this.applyVars();
        clear(this.root);
        h("div", "msg", msg, this.root);
    }

    public render(): void {
        const prevSc = this.root.querySelector<HTMLElement>(".lst-sc");
        const scrollTop = prevSc ? prevSc.scrollTop : 0;
        const prevTl = this.root.querySelector<HTMLElement>(".tl-sc");
        const scrollLeft = prevTl ? prevTl.scrollLeft : 0;
        this.applyVars();
        clear(this.root);
        this.mount = this.root;
        this.actionsVisible = this.cfg.showActions;
        this.fit();
        if (this.cfg.skin !== "minimal" && this.cfg.showHeader && this.fitsHeader()) {
            this.mount = this.modernFrame(this.mount);
        }
        switch (this.cfg.layout) {
            case "lista": this.renderList(); break;
            case "timeline": this.renderTimeline(); break;
            case "botoes": this.renderButtons(); break;
            case "anoMes": this.renderYearMonth(); break;
            case "compacto": this.renderCompact(); break;
            case "menu": this.renderMenu(); break;
            case "pesquisa": this.renderSearch(); break;
            default: this.renderFull(this.cfg.layout === "completo");
        }
        const L = this.cfg.layout;
        if (this.cfg.showCompare && (L === "anoMes" || L === "timeline" || L === "botoes") && this.height() / this.fs >= 6) {
            this.mount.appendChild(this.compareControl(true));
        }
        const sc = this.root.querySelector<HTMLElement>(".lst-sc");
        if (sc && scrollTop) sc.scrollTop = scrollTop;
        const tl = this.root.querySelector<HTMLElement>(".tl-sc");
        if (tl) {
            if (this.tlScrollPending) {
                this.tlScrollPending = false;
                const target = tl.querySelector<HTMLElement>(".tl-u.rs") || tl.querySelector<HTMLElement>(".tl-u.now")
                    || tl.querySelector<HTMLElement>(".tl-u:last-child");
                if (target) tl.scrollLeft = Math.max(0, target.offsetLeft - tl.clientWidth / 3);
            } else if (scrollLeft) {
                tl.scrollLeft = scrollLeft;
            }
        }
    }

    // ---------- Estado ----------

    private rangeMode(): boolean {
        return this.rangeOverride !== null ? this.rangeOverride : this.cfg.rangeMode;
    }

    private todayRef(): Date {
        return refDate(this.cfg, this.data);
    }

    private immediate(): boolean {
        const l = this.cfg.layout;
        return this.cfg.applyMode === "instantaneo" || l === "botoes" || l === "anoMes" || l === "lista" || l === "timeline" || l === "menu" || l === "pesquisa" || !this.actionsVisible;
    }

    private goTo(d: Date): void {
        this.viewY = d.getFullYear();
        this.viewM = d.getMonth();
    }

    private shift(delta: number): void {
        this.goTo(new Date(this.viewY, this.viewM + delta, 1));
        this.render();
    }

    /** Mês de início do ano fiscal (0 = janeiro). */
    private fsm(): number {
        return Math.max(0, Math.min(11, (this.cfg.fiscalStart || 1) - 1));
    }

    private bizOnly(): boolean {
        return this.bizOverride !== null ? this.bizOverride : this.cfg.bizOnly;
    }

    /** Dias úteis (seg–sex, sem feriado) dentro do intervalo. */
    private businessDays(r: D.Range): Date[] {
        const sk = D.key(r.start), ek = D.key(r.end);
        const src = this.data.keys.length ? this.data.keys.filter(k => k >= sk && k <= ek) : [];
        if (!src.length) for (let d = r.start; D.key(d) <= ek; d = D.addDays(d, 1)) src.push(D.key(d));
        const out: Date[] = [];
        src.forEach(k => {
            const d = D.toDate(k);
            if (d && d.getDay() !== 0 && d.getDay() !== 6 && !this.data.holidays.has(k)) out.push(d);
        });
        return out;
    }

    private emit(r: D.Range | null, days?: Date[]): void {
        // "Mesmo período do ano anterior" depende da seleção do momento: não é recalculado ao reabrir.
        const preset = this.activePreset === "nBack" ? `nBack:${this.nBack}:${this.nBackUnit}`
            : this.activePreset === "nFwd" ? `nFwd:${this.nFwd}:${this.nFwdUnit}`
            : this.activePreset === "mesmoPeriodoAA" ? null : this.activePreset;
        if (r && this.bizOnly()) {
            const base = days ? days.filter(d => { const w = d.getDay(); return w !== 0 && w !== 6 && !this.data.holidays.has(D.key(d)); })
                : this.businessDays(r);
            // Período sem nenhum dia útil (ex.: só fim de semana): filtra o período inteiro, igual ao visual.
            this.onApply(r, base.length ? base : undefined, preset);
        } else {
            this.onApply(r, days, preset);
        }
    }

    private commit(): void {
        this.syncListFromRange();
        this.emit(this.getRange(), this.extras.length ? this.multiDays() : undefined);
        if (this.cfg.layout === "compacto") this.compactOpen = false;
        this.render();
    }

    private setDraft(r: D.Range | null, preset: string | null): void {
        if (this.editCmp && r) {
            // Modo personalizado: o clique define o período de comparação.
            this.cmpCustom = r;
            this.editCmp = false;
            this.applyOrRender();
            return;
        }
        this.extras = [];
        this.start = r ? r.start : null;
        this.end = r ? r.end : null;
        this.activePreset = preset;
        if (r) this.goTo(r.start);
        this.syncListFromRange();
        if (this.immediate()) this.commit(); else this.render();
    }

    private choosePreset(k: PresetKey): void {
        const r = D.presetRange(k, this.todayRef(), this.data.min, this.data.max, this.cfg.weekStartsMonday,
            this.cfg.fiscalStart - 1, this.getRange(), relOpts(this.cfg));
        if (r) this.setDraft(r, k);
    }

    private pickDay(d: Date, add = false): void {
        if (this.editCmp) {
            // Comparação personalizada: dois cliques (início e fim).
            if (!this.cmpPending) { this.cmpPending = d; this.cmpCustom = { start: d, end: d }; this.render(); return; }
            const a = this.cmpPending;
            this.cmpCustom = D.key(d) < D.key(a) ? { start: d, end: a } : { start: a, end: d };
            this.cmpPending = null;
            this.editCmp = false;
            this.applyOrRender();
            return;
        }
        if (add && this.cfg.multiRange && this.rangeMode() && this.start && this.end) {
            // Ctrl + clique: guarda o período atual e começa outro.
            this.extras.push({ start: this.start, end: this.end });
            this.start = d; this.end = null;
            this.activePreset = null;
            this.render();
            return;
        }
        if (!add && !(this.start && !this.end)) this.extras = [];
        if (!this.rangeMode()) {
            this.start = d; this.end = d;
        } else if (!this.start || this.end) {
            this.start = d; this.end = null;
        } else if (D.key(d) < D.key(this.start)) {
            this.end = this.start; this.start = d;
        } else {
            this.end = d;
        }
        this.activePreset = null;
        if (this.start && this.end && this.immediate()) this.commit(); else this.render();
    }

    private clearAll(): void {
        this.start = null; this.end = null; this.activePreset = null;
        this.extras = [];
        this.cmpPending = null;
        if (this.compareMode() === "personalizado") this.cmpCustom = null;
        this.listSel.clear();
        this.emit(null);
        this.render();
    }

    private isDisabled(d: Date): boolean {
        if (!this.cfg.disableOutOfRange) return false;
        const k = D.key(d);
        return (!!this.data.min && k < D.key(this.data.min)) || (!!this.data.max && k > D.key(this.data.max));
    }

    // ---------- Estilo ----------

    private applyVars(): void {
        const c = this.cfg.colors, s = this.root.style;
        s.setProperty("--p", c.primary);
        s.setProperty("--ps", c.primarySoft);
        s.setProperty("--op", c.onPrimary);
        s.setProperty("--bg", c.background);
        s.setProperty("--sf", c.surface);
        s.setProperty("--tx", c.text);
        s.setProperty("--mu", c.muted);
        s.setProperty("--bd", c.border);
        s.setProperty("--hol", c.holiday);
        s.setProperty("--cmp", c.compare || c.holiday);
        s.setProperty("--heatc", c.heat || c.primary);
        s.setProperty("--r", `${this.cfg.radius}px`);
        s.setProperty("--ff", `"${this.cfg.fontFamily}", "Segoe UI", sans-serif`);
        s.setProperty("--cbg", this.cfg.transparentBg ? "transparent" : c.background);
        const cls = ["thr", `btn-${this.cfg.btnStyle}`, `skin-${this.cfg.skin}`];
        const dark = this.luminance(c.background) < 0.45;
        if (dark) cls.push("dark");
        // Controles nativos (calendário do navegador) seguem o tema claro/escuro e a cor de destaque.
        s.colorScheme = dark ? "dark" : "light";
        s.setProperty("accent-color", c.primary);
        if (this.cfg.transparentBg) cls.push("transp");
        s.setProperty("--sh-d", dark ? "rgba(0,0,0,.55)" : "rgba(0,0,0,.10)");
        s.setProperty("--sh-l", dark ? "rgba(255,255,255,.05)" : "rgba(255,255,255,.95)");
        if (this.cfg.selFill) cls.push("sel-fill");
        if (this.cfg.selBold) cls.push("sel-bold");
        if (this.cfg.selUnderline) cls.push("sel-under");
        if (this.cfg.selBorder) cls.push("sel-border");
        this.root.className = cls.join(" ");
    }

    private luminance(hex: string): number {
        const m = /^#?([0-9a-f]{6})/i.exec(hex || "");
        if (!m) return 1;
        const n = parseInt(m[1], 16);
        return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
    }

    /** Tamanho de referência de cada layout (px) usado para escalar o visual. */
    private refSize(): [number, number] {
        switch (this.cfg.layout) {
            case "calendario": return this.cfg.months >= 2 ? [860, 380] : [480, 380];
            case "compacto": return [380, 0];
        case "menu": return [320, 0];
        case "pesquisa": return [360, 0];
            case "botoes": return [Math.max(1, this.cfg.pills.length) * 120, 0];
            case "anoMes": return this.ymGrid()
                ? [(this.root.clientWidth || 0) < 560 ? 420 : Math.max(680, 360 + (this.cfg.showPills ? this.cfg.pills.length * 115 : 0)), (this.root.clientWidth || 0) < 560 ? 520 : 330]
                : [600 + (this.cfg.showPills ? this.cfg.pills.length * 115 : 0), 0];
            case "lista": return [300, 0];
            case "timeline": return [760, 0];
            default: return this.cfg.months >= 2 ? [1040, 420] : [640, 400];
        }
    }

    /** Ajusta o tamanho da fonte (e, por consequência, tudo em em) ao espaço disponível. */
    private fit(): void {
        const base = this.cfg.fontSize;
        let fs = base;
        const w = this.mount.clientWidth, hh = this.mount.clientHeight;
        if (this.cfg.autoScale && w > 0) {
            const [rw, rh] = this.refSize();
            // O cabeçalho do estilo Moderno ocupa ~3.1em de altura.
            const head = this.cfg.skin !== "minimal" && this.cfg.showHeader && hh / base >= 3.1 + 4.5 ? 3.1 * base : 0;
            let k = w / rw;
            if (rh > 0 && hh > 0) k = Math.min(k, hh / (rh + head));
            if (rh === 0 && hh > 0 && this.cfg.layout !== "compacto" && this.cfg.layout !== "lista" && this.cfg.layout !== "menu" && this.cfg.layout !== "pesquisa") {
                const tlH = 120 + (this.cfg.showPills && this.cfg.pills.length ? 56 : 0);
                const baseH = this.cfg.layout === "anoMes" ? 110 : this.cfg.layout === "timeline" ? tlH : 56;
                k = Math.min(k, hh / (baseH + head));
            }
            if (this.cfg.layout === "compacto" && hh > 0 && !this.compactOpen) k = Math.min(k, hh / 44);
        if ((this.cfg.layout === "menu" || this.cfg.layout === "pesquisa") && hh > 0) k = Math.min(k, hh / 44);
            // Na lista a largura extra não ajuda a ler: limita a ampliação.
            const maxK = this.cfg.layout === "lista" ? Math.min(this.cfg.maxScale, 1.25) : this.cfg.maxScale;
            fs = Math.max(base * 0.85, Math.min(base * maxK, base * k));
        }
        this.fs = fs;
        this.mount.style.fontSize = `${fs.toFixed(2)}px`;
    }

    /** O cabeçalho (~3.1em) só aparece se ainda sobrar a altura mínima do layout. */
    private fitsHeader(): boolean {
        const emH = (this.root.clientHeight || 400) / this.fs;
        const min: Record<string, number> = { compacto: 4.5, menu: 4.5, pesquisa: 6, botoes: 5, anoMes: this.ymGrid() ? 14 : 7, lista: 9, calendario: 18, completo: 18,
            timeline: this.cfg.showPills && this.cfg.pills.length ? 12 : 7.5 };
        return emH >= 3.1 + (min[this.cfg.layout] || 18);
    }

    private width(): number {
        return this.mount.clientWidth || this.root.clientWidth || 600;
    }

    private height(): number {
        return this.mount.clientHeight || this.root.clientHeight || 400;
    }

    // ---------- Layouts ----------

    private renderFull(withSidebar: boolean): void {
        const card = h("div", "card", undefined, this.mount);
        const emW = this.width() / this.fs, emH = this.height() / this.fs;
        const showSide = withSidebar && emW >= 34 && emH >= 17;
        if (showSide) card.appendChild(this.sidebar());

        const main = h("div", "mainp", undefined, card);
        this.actionsVisible = this.cfg.showActions && emH >= 19;
        if (this.actionsVisible) main.appendChild(this.actions());
        if (this.cfg.showInputs && emH >= 22.5) main.appendChild(this.inputs());

        if (this.cfg.showCompare && !showSide && emH >= 20) main.appendChild(this.compareControl(true));
        const pillKeys = this.pillKeys(withSidebar && !showSide).filter(() => emH >= 21 || !showSide);
        if (pillKeys.length && this.cfg.pillsPosition === "topo") main.appendChild(this.pills(pillKeys));
        main.appendChild(this.calendars(emW - (showSide ? 13.5 : 0)));
        if (pillKeys.length && this.cfg.pillsPosition === "base") main.appendChild(this.pills(pillKeys));
        // Campos "Últimos N": só ficam se couberem de verdade no painel lateral (medido depois de desenhar).
        const side = card.querySelector<HTMLElement>(".side");
        if (side && side.scrollHeight > side.clientHeight + 2) {
            side.querySelectorAll(".nd, .nd-sp").forEach(e => e.remove());
        }
    }

    private pillKeys(includeSidebarPresets: boolean): PresetKey[] {
        const list: PresetKey[] = [];
        if (includeSidebarPresets) list.push(...this.cfg.presets);
        if (this.cfg.showPills) this.cfg.pills.forEach(k => { if (list.indexOf(k) < 0) list.push(k); });
        return list;
    }

    private renderCompact(): void {
        if (this.cfg.compactNative) { this.renderCompactNative(); return; }
        const wrap = h("div", "cmp", undefined, this.mount);
        const row = h("div", "inps", undefined, wrap);
        const box = (d: Date | null, active: boolean) => {
            const b = h("div", "inp" + (active ? " act" : ""), undefined, row);
            b.appendChild(icon("cal"));
            h("span", d ? "v" : "v ph", d ? D.format(d, this.cfg.dateFormat) : this.cfg.dateFormat.toLowerCase(), b);
            b.onclick = () => {
                if (this.onExpand) { this.onExpand(); return; }
                this.compactOpen = !this.compactOpen;
                this.render();
            };
        };
        box(this.start, this.compactOpen && (!this.start || !!this.end));
        if (this.rangeMode()) box(this.end, this.compactOpen && !!this.start && !this.end);

        if (this.cfg.showPills && this.cfg.pills.length && !this.compactOpen) {
            wrap.appendChild(this.pills(this.cfg.pills));
        }

        if (this.compactOpen) {
            const pop = h("div", "pop", undefined, wrap);
            const top = h("div", "acts", undefined, pop);
            if (this.cfg.showTodayButton) this.todayBtn(top);
            h("div", "sp", undefined, top);
            this.clearBtn(top);
            if (!this.immediate()) this.applyBtn(top);
            top.appendChild(iconButton("close", "ib", () => { this.compactOpen = false; this.render(); }, "Fechar"));
            const keys = this.pillKeys(true);
            if (keys.length) pop.appendChild(this.pills(keys));
            pop.appendChild(this.calendars(this.width() / this.fs - 3));
        }
    }

    /**
     * Compacto com controles nativos do navegador. O calendário de <input type="date"> e a lista de
     * <select> são desenhados pelo navegador e são os únicos que conseguem abrir fora da área do visual.
     */
    private renderCompactNative(): void {
        this.actionsVisible = false;   // sem botão Aplicar: cada escolha aplica na hora
        const wrap = h("div", "cmp nat", undefined, this.mount);
        const row = h("div", "inps", undefined, wrap);
        const min = this.data.min && this.cfg.disableOutOfRange ? D.key(this.data.min) : "";
        const max = this.data.max && this.cfg.disableOutOfRange ? D.key(this.data.max) : "";
        const field = (val: Date | null, which: "s" | "e", title: string) => {
            const b = h("label", "inp", undefined, row);
            b.appendChild(icon("cal"));
            const i = h("input", "nd-date", undefined, b);
            i.type = "date";
            this.nativeZoom(i);
            i.title = title;
            if (min) i.min = min;
            if (max) i.max = max;
            i.value = val ? D.key(val) : "";
            i.onchange = () => {
                const d = i.value ? D.toDate(i.value) : null;
                if (!d) {
                    if (which === "s") this.start = null; else this.end = null;
                    if (!this.start && !this.end) this.clearAll();
                    return;
                }
                if (which === "s" || !this.rangeMode()) {
                    this.start = d;
                    if (!this.rangeMode() || !this.end || D.key(this.end) < D.key(d)) this.end = d;
                } else {
                    this.end = d;
                    if (!this.start || D.key(this.start) > D.key(d)) this.start = d;
                }
                this.activePreset = null;
                this.goTo(d);
                this.commit();
            };
        };
        field(this.start, "s", this.rangeMode() ? "Data inicial" : "Data");
        if (this.rangeMode()) field(this.end, "e", "Data final");

        const keys = this.cfg.showPills ? this.pillKeys(true) : [];
        if (keys.length) {
            const sb = h("label", "inp sel", undefined, row);
            const s = h("select", "nd-sel", undefined, sb);
            this.nativeZoom(s);
            const ph = h("option", undefined, "Atalhos", s);
            ph.value = "";
            keys.forEach(k => {
                const o = h("option", undefined, presetLabel(this.cfg, k), s);
                o.value = k;
            });
            s.value = this.activePreset && keys.indexOf(this.activePreset as PresetKey) >= 0 ? this.activePreset : "";
            s.onchange = () => { if (s.value) this.choosePreset(s.value as PresetKey); };
        }
    }

    /**
     * O Chrome/Edge desenham o calendário e a lista nativos proporcionais ao zoom do campo.
     * Aplica zoom no campo e reduz a fonte na mesma proporção, para a caixa continuar do mesmo tamanho.
     */
    private nativeZoom(el: HTMLElement): void {
        const z = (this.cfg.nativeZoom || 100) / 100;
        if (z === 1) return;
        el.style.setProperty("zoom", String(z));
        el.style.fontSize = `${(1 / z).toFixed(3)}em`;
    }

    /**
     * Menu suspenso nativo: uma única caixa cujo menu é desenhado pelo navegador, por cima do relatório
     * (o único tipo de lista que consegue sair da área do visual). Escolha única por vez.
     */
    private renderMenu(): void {
        this.actionsVisible = false;
        const wrap = h("div", "cmp nat menu", undefined, this.mount);
        const row = h("div", "inps", undefined, wrap);
        const box = h("label", "inp sel", undefined, row);
        box.appendChild(icon("cal"));
        const s = h("select", "nd-sel", undefined, box);
        s.title = this.cfg.title || "Período";
        s.setAttribute("aria-label", this.cfg.title || "Período");
        this.nativeZoom(s);
        const opts = this.menuOptions();
        const opt = (parent: HTMLElement, value: string, text: string) => {
            const o = h("option", undefined, text, parent);
            o.value = value;
            return o;
        };
        const cur = this.menuCurrent(opts);
        if (cur === "__custom") {
            const r = this.getRange();
            const o = opt(s, "__custom", r ? this.rangeText(r) : "Personalizado");
            o.disabled = true;
        }
        opt(s, "", "Todas as datas");
        opts.forEach(g => {
            const og = h("optgroup", undefined, undefined, s);
            og.label = g.label;
            g.items.forEach(it => opt(og, it.value, it.text));
        });
        s.value = cur;
        s.onchange = () => this.menuPick(s.value, opts);
    }

    /**
     * Pesquisa: o usuário digita "2025", "nov 2025", "15/11/2025", "01/11 a 15/11/2025", "1º tri 2025",
     * "últimos 30 dias" ou o nome de um atalho e aperta Enter.
     */
    private renderSearch(): void {
        this.actionsVisible = false;
        const wrap = h("div", "srch", undefined, this.mount);
        const row = h("div", "inps", undefined, wrap);
        const box = h("label", "inp srch-box", undefined, row);
        box.appendChild(icon("search"));
        const inp = h("input", "srch-i", undefined, box);
        inp.type = "text";
        inp.placeholder = "Digite ano, mês, data ou período";
        inp.setAttribute("aria-label", "Pesquisar período");
        inp.autocomplete = "off";
        inp.spellcheck = false;
        // Mostra o texto digitado enquanto a seleção for a dele; se o filtro mudou por fora, mostra as datas.
        const r = this.getRange();
        const selKey = r ? `${D.key(r.start)}..${D.key(r.end)}` : "";
        inp.value = this.searchText && selKey === this.searchSel ? this.searchText : (r ? this.rangeText(r) : "");
        if (this.cfg.searchSuggest) {
            inp.setAttribute("list", this.dlId);
            const dl = h("datalist", undefined, undefined, wrap);
            dl.id = this.dlId;
            searchSuggestions(this.cfg, this.data.keys).forEach(sug => { const o = h("option", undefined, undefined, dl); o.value = sug; });
        }
        const run = () => this.runSearch(inp.value);
        inp.onkeydown = (e: KeyboardEvent) => {
            if (e.key === "Enter") { e.preventDefault(); run(); }
            if (e.key === "Escape") { inp.value = ""; this.searchMsg = ""; this.render(); }
        };
        inp.onchange = () => { if (inp.value !== this.searchText) run(); };
        if (inp.value) {
            const x = iconButton("close", "ib srch-x", () => { this.searchText = ""; this.runSearch(""); }, "Limpar");
            box.appendChild(x);
        }
        const emH = this.height() / this.fs;
        if (emH >= 3.6) {
            const msg = this.searchMsg || (r ? "Filtrando: " + this.rangeText(r) : "Ex.: 2025 · nov 2025 · 15/11/2025 · 01/11 a 15/11/2025");
            h("div", "srch-f" + (this.searchErr ? " err" : ""), msg, wrap);
        }
        if (this.cfg.searchExamples && emH >= 6.5) {
            const ex = h("div", "srch-ex", undefined, wrap);
            SEARCH_EXAMPLES.forEach(t => {
                const b = h("button", "srch-c", t, ex);
                b.onclick = () => this.runSearch(t);
            });
        }
    }

    private runSearch(text: string): void {
        const res = parseSearch(text, this.cfg, this.todayRef(), this.data.min, this.data.max);
        if (res.clear) {
            this.searchText = ""; this.searchMsg = ""; this.searchErr = false;
            this.clearAll();
            return;
        }
        if (res.error || !res.range) {
            this.searchMsg = res.error || "Não entendi.";
            this.searchErr = true;
            this.render();
            const i = this.root.querySelector<HTMLInputElement>(".srch-i");
            if (i) { i.value = text; i.focus(); }
            return;
        }
        const r = res.range;
        const outside = this.data.min && this.data.max && (D.key(r.end) < D.key(this.data.min) || D.key(r.start) > D.key(this.data.max));
        this.searchErr = false;
        this.searchMsg = outside ? "Sem dados nesse período: " + this.rangeText(r) : "";
        this.searchText = text.trim();
        this.searchSel = `${D.key(r.start)}..${D.key(r.end)}`;
        if (res.preset) this.choosePreset(res.preset); else this.setDraft(r, null);
    }

    /** Grupos do menu: atalhos e anos › (trimestres) › meses. Fiscal, se configurado. */
    private menuOptions(): { label: string; items: { value: string; text: string; range: D.Range | null }[] }[] {
        const groups: { label: string; items: { value: string; text: string; range: D.Range | null }[] }[] = [];
        const t = this.todayRef(), o = relOpts(this.cfg);
        if (this.cfg.menuPresets) {
            const keys: PresetKey[] = [];
            [...this.cfg.presets, ...(this.cfg.showPills ? this.cfg.pills : [])].forEach(k => { if (keys.indexOf(k) < 0) keys.push(k); });
            const items = keys.map(k => ({
                value: `p:${k}`, text: presetLabel(this.cfg, k),
                range: k === "mesmoPeriodoAA" ? null
                    : D.presetRange(k, t, this.data.min, this.data.max, this.cfg.weekStartsMonday, this.fsm(), null, o)
            }));
            if (items.length) groups.push({ label: "Atalhos", items });
        }
        if (!this.data.min || !this.data.max) return groups;
        const fsm = this.fsm();
        const y0 = D.fiscalYearStart(this.data.min, fsm).getFullYear(), y1 = D.fiscalYearStart(this.data.max, fsm).getFullYear();
        const years: number[] = [];
        for (let y = y0; y <= y1; y++) years.push(y);
        if (this.cfg.listOrder === "desc") years.reverse();
        const ind = " ";   // recuo (espaço largo): o menu nativo não aceita estilo por item
        const minK = D.key(this.data.min), maxK = D.key(this.data.max);
        const has = (s: Date, e: Date) => D.key(s) <= maxK && D.key(e) >= minK;
        const items: { value: string; text: string; range: D.Range | null }[] = [];
        years.forEach(y => {
            const ys = new Date(y, fsm, 1), ye = new Date(y + 1, fsm, 0);
            items.push({ value: `y:${y}`, text: fsm ? `Ano fiscal ${D.fiscalLabel(y, fsm)}` : String(y), range: { start: ys, end: ye } });
            const months: number[] = [];
            for (let i = 0; i < 12; i++) months.push(i);
            if (this.cfg.listOrder === "desc") months.reverse();
            const quarterOf = (i: number) => Math.floor(i / 3);
            let lastQ = -1;
            months.forEach(i => {
                const ms = new Date(y, fsm + i, 1), me = new Date(y, fsm + i + 1, 0);
                if (!has(ms, me)) return;
                const q = quarterOf(i);
                if (this.cfg.menuQuarters && q !== lastQ) {
                    lastQ = q;
                    const qs = new Date(y, fsm + q * 3, 1), qe = new Date(y, fsm + q * 3 + 3, 0);
                    items.push({ value: `q:${y}:${q}`, text: `${ind}${q + 1}º trimestre`, range: { start: qs, end: qe } });
                }
                const pad = this.cfg.menuQuarters ? ind + ind : ind;
                items.push({ value: `m:${y}:${i}`, text: `${pad}${D.MONTHS_LONG[ms.getMonth()]} ${ms.getFullYear()}`, range: { start: ms, end: me } });
            });
        });
        groups.push({ label: fsm ? "Anos fiscais e meses" : "Anos e meses", items });
        return groups;
    }

    /** Opção que corresponde à seleção atual ("" = nada, "__custom" = período que não está no menu). */
    private menuCurrent(groups: { items: { value: string; range: D.Range | null }[] }[]): string {
        const r = this.getRange();
        if (!r) return "";
        if (this.activePreset) {
            const v = `p:${this.activePreset}`;
            if (groups.some(g => g.items.some(it => it.value === v))) return v;
        }
        if (this.extras.length) return "__custom";
        for (const g of groups) {
            if (g.items[0] && g.items[0].value.indexOf("p:") === 0) continue;
            const hit = g.items.find(it => D.sameRange(it.range, r));
            if (hit) return hit.value;
        }
        return "__custom";
    }

    private menuPick(v: string, groups: { items: { value: string; range: D.Range | null }[] }[]): void {
        if (!v) { this.clearAll(); return; }
        if (v.indexOf("p:") === 0) { this.choosePreset(v.slice(2) as PresetKey); return; }
        for (const g of groups) {
            const it = g.items.find(x => x.value === v);
            if (it && it.range) { this.setDraft(it.range, null); return; }
        }
    }

    private renderButtons(): void {
        const wrap = h("div", "btns", undefined, this.mount);
        wrap.appendChild(this.pills(this.cfg.pills.length ? this.cfg.pills : this.cfg.presets));
        if (this.cfg.showInputs && this.height() / this.fs >= 5.5) {
            const r = this.getRange();
            h("div", "cap", r ? this.rangeText(r) : "Nenhum período selecionado", wrap);
        }
    }

    /** Ano fiscal exibido no layout Ano e mês (ano em que ele começa). Com ano civil, é o próprio ano. */
    private viewFY(): number {
        return this.viewM >= this.fsm() ? this.viewY : this.viewY - 1;
    }

    private renderYearMonth(): void {
        const wrap = h("div", "ym", undefined, this.mount);
        const top = h("div", "ym-top", undefined, wrap);
        const showPills = this.cfg.showPills && this.cfg.pills.length > 0;
        const align = this.cfg.pillsAlign;
        const fsm = this.fsm();
        const fy = this.viewFY();
        if (showPills && align === "esquerda") { top.appendChild(this.pills(this.cfg.pills, "esquerda")); h("div", "sp", undefined, top); }
        const strip = h("div", `ym-years s-${this.cfg.pillShape}`, undefined, top);
        const minY = this.cfg.disableOutOfRange && this.data.min ? D.fiscalYearStart(this.data.min, fsm).getFullYear() : -Infinity;
        const maxY = this.cfg.disableOutOfRange && this.data.max ? D.fiscalYearStart(this.data.max, fsm).getFullYear() : Infinity;
        const prevY = iconButton("left", "ib", () => { this.viewY--; this.render(); }, "Ano anterior");
        prevY.disabled = fy <= minY;
        strip.appendChild(prevY);
        const r = this.getRange();
        const n = this.cfg.yearsCount;
        if (this.yrStart === null || fy < this.yrStart || fy > this.yrStart + n - 1) {
            this.yrStart = fy - n + 1;
        }
        for (let y = this.yrStart; y < this.yrStart + n; y++) {
            const ys = new Date(y, fsm, 1), ye = new Date(y + 1, fsm, 0);
            const fullYear = r && D.key(r.start) === D.key(ys) && D.key(r.end) === D.key(ye);
            const b = h("button", "yb" + (y === fy ? " cur" : "") + (fullYear ? " on" : ""), D.fiscalLabel(y, fsm), strip);
            if (fsm) b.title = `Ano fiscal ${D.format(ys, this.cfg.dateFormat)} a ${D.format(ye, this.cfg.dateFormat)}`;
            b.onclick = () => {
                this.viewY = y;
                this.viewM = fsm;
                this.setDraft({ start: ys, end: ye }, null);
            };
        }
        const nextY = iconButton("right", "ib", () => { this.viewY++; this.render(); }, "Próximo ano");
        nextY.disabled = fy >= maxY;
        strip.appendChild(nextY);
        if (showPills && align === "direita") { h("div", "sp", undefined, top); top.appendChild(this.pills(this.cfg.pills, "direita")); }
        if (showPills && align === "centro") wrap.insertBefore(this.pills(this.cfg.pills, "centro"), top.nextSibling);

        if (this.ymGrid()) {
            wrap.classList.add("grid");
            this.renderYmGrid(wrap, r);
            return;
        }

        const months = h("div", `ym-months lbl-${this.cfg.monthLabel}`, undefined, wrap);
        const sk = r ? D.key(r.start) : "", ek = r ? D.key(r.end) : "";
        for (let i = 0; i < 12; i++) {
            // Meses na ordem do ano fiscal (com ano civil, jan a dez).
            const ms = new Date(fy, fsm + i, 1), me = new Date(fy, fsm + i + 1, 0);
            const mi = ms.getMonth();
            const msk = D.key(ms), mek = D.key(me);
            let cls = "mb";
            if (r && msk >= sk && mek <= ek) {
                cls += (msk === sk || mek === ek) ? " on" : " mid";
            }
            const off = this.isDisabled(me) && this.isDisabled(ms);
            if (off) cls += " off";
            const label = this.cfg.monthLabel === "completo" ? D.MONTHS_LONG[mi]
                : this.cfg.monthLabel === "uma" ? D.MONTHS_SHORT[mi].charAt(0).toLowerCase() : D.MONTHS_SHORT[mi];
            const b = h("button", cls, label, months);
            b.title = `${D.MONTHS_LONG[mi]} ${ms.getFullYear()}`;
            b.disabled = off;
            this.decorateMonth(b, ms, me);
            b.onclick = (e: MouseEvent) => this.monthClick(e, ms, me);
        }
        if (this.cfg.showHint) {
            h("div", "hint", "Clique em um mês. Shift + clique estende o período. Clique no ano seleciona o ano inteiro.", wrap);
        }
    }

    /** Marca comparação e mapa de calor num botão de mês (escala pelos meses do ano exibido). */
    private decorateMonth(b: HTMLElement, ms: Date, me: Date): void {
        const cr = this.getCompare();
        if (cr && D.key(ms) <= D.key(cr.end) && D.key(me) >= D.key(cr.start)) b.classList.add("cmp");
        if (!this.heatOn()) return;
        const fy = this.viewFY(), fsm = this.fsm();
        const vals: number[] = [];
        for (let i = 0; i < 12; i++) {
            const v = this.heatSum(D.key(new Date(fy, fsm + i, 1)), D.key(new Date(fy, fsm + i + 1, 0)));
            if (v !== null) vals.push(v);
        }
        if (!vals.length) return;
        this.paintHeat(b, this.heatSum(D.key(ms), D.key(me)), Math.min(...vals), Math.max(...vals));
    }

    /** Grade quando o visual é alto; faixa quando é baixo (ou conforme a escolha no editor). */
    private ymGrid(): boolean {
        if (this.cfg.ymStyle === "grade") return true;
        if (this.cfg.ymStyle === "faixa") return false;
        return (this.root.clientHeight || 0) >= 200;
    }

    private monthClick(e: MouseEvent, ms: Date, me: Date): void {
        const msk = D.key(ms);
        if ((e.shiftKey || e.ctrlKey) && this.monthAnchor && this.rangeMode()) {
            const a = this.monthAnchor;
            const s = D.key(a) < msk ? a : ms;
            const en = D.key(a) < msk ? me : new Date(a.getFullYear(), a.getMonth() + 1, 0);
            this.setDraft({ start: s, end: en }, null);
        } else {
            this.monthAnchor = ms;
            this.setDraft({ start: ms, end: me }, null);
        }
    }

    /** Versão em grade: 4 colunas de trimestre (fiscal, se configurado) com 3 cartões de mês cada. */
    private renderYmGrid(wrap: HTMLElement, r: D.Range | null): void {
        const fsm = this.fsm();
        const y = this.viewFY();
        const fyLbl = D.fiscalLabel(y, fsm);
        const sk = r ? D.key(r.start) : "", ek = r ? D.key(r.end) : "";
        const t = this.todayRef();
        const nowKey = `${t.getFullYear()}-${t.getMonth()}`;
        const narrow = this.width() < 560;
        const grid = h("div", "ymg" + (narrow ? " n" : ""), undefined, wrap);
        for (let q = 0; q < 4; q++) {
            const col = h("div", "ymq", undefined, grid);
            const qs = new Date(y, fsm + q * 3, 1), qe = new Date(y, fsm + q * 3 + 3, 0);
            const qOn = !!r && sk === D.key(qs) && ek === D.key(qe);
            const qOff = this.isDisabled(qs) && this.isDisabled(qe);
            const qh = h("button", "ymq-h" + (qOn ? " on" : ""), `${q + 1}º trimestre`, col);
            qh.title = `Selecionar o ${q + 1}º trimestre de ${fyLbl}`;
            qh.disabled = qOff;
            qh.onclick = () => this.setDraft({ start: qs, end: qe }, null);
            for (let i = q * 3; i < q * 3 + 3; i++) {
                const ms = new Date(y, fsm + i, 1), me = new Date(y, fsm + i + 1, 0);
                const m = ms.getMonth(), my = ms.getFullYear();
                const msk = D.key(ms), mek = D.key(me);
                let cls = "ymc";
                if (r && msk >= sk && mek <= ek) cls += (msk === sk || mek === ek) ? " on" : " mid";
                const off = this.isDisabled(me) && this.isDisabled(ms);
                if (off) cls += " off";
                const isNow = `${my}-${m}` === nowKey;
                if (isNow) cls += " now";
                const c = h("button", cls, undefined, col);
                const name = this.cfg.monthLabel === "completo" ? D.MONTHS_LONG[m] : D.MONTHS_SHORT[m];
                h("span", "ymc-n", fsm && my !== y ? `${name} ${String(my).slice(2)}` : name, c);
                if (isNow) h("span", "ymc-s", "mês atual", c);
                c.title = `${D.MONTHS_LONG[m]} de ${my}`;
                c.disabled = off;
                this.decorateMonth(c, ms, me);
                c.onclick = (e: MouseEvent) => this.monthClick(e, ms, me);
            }
        }
        if (this.cfg.showHint) {
            h("div", "hint", "Clique em um mês, num trimestre ou no ano. Shift + clique estende o período.", wrap);
        }
    }

    // ---------- Layout Linha do tempo ----------

    private grain(): Grain {
        return this.grainOverride || this.cfg.tlGrain;
    }

    /** Unidades da linha do tempo (ano, trimestre, mês, semana ou dia) cobrindo o período dos dados. */
    private tlUnits(): { start: Date; end: Date; label: string; group: string; title: string }[] {
        const g = this.grain();
        const t = this.todayRef();
        const min = this.data.min || new Date(t.getFullYear() - 1, 0, 1);
        const max = this.data.max || new Date(t.getFullYear(), 11, 31);
        const out: { start: Date; end: Date; label: string; group: string; title: string }[] = [];
        const fsm = this.fsm();
        if (g === "ano") {
            const y0 = D.fiscalYearStart(min, fsm).getFullYear(), y1 = D.fiscalYearStart(max, fsm).getFullYear();
            for (let y = y0; y <= y1; y++) {
                const lbl = D.fiscalLabel(y, fsm);
                out.push({ start: new Date(y, fsm, 1), end: new Date(y + 1, fsm, 0), label: lbl, group: "", title: lbl });
            }
        } else if (g === "trimestre" || g === "mes") {
            const step = g === "trimestre" ? 3 : 1;
            // Trimestres seguem o início do ano fiscal (com ano civil, jan/abr/jul/out).
            const back = g === "trimestre" ? (((min.getMonth() - fsm) % 3) + 3) % 3 : 0;
            let d = new Date(min.getFullYear(), min.getMonth() - back, 1);
            while (D.key(d) <= D.key(max)) {
                const e = new Date(d.getFullYear(), d.getMonth() + step, 0);
                const q = Math.floor(((d.getMonth() - fsm + 12) % 12) / 3) + 1;
                const fy = D.fiscalLabel(D.fiscalYearStart(d, fsm).getFullYear(), fsm);
                out.push({
                    start: d, end: e,
                    label: g === "trimestre" ? `T${q}` : D.MONTHS_SHORT[d.getMonth()],
                    group: g === "trimestre" ? fy : String(d.getFullYear()),
                    title: g === "trimestre" ? `${q}º trimestre de ${fy}` : `${D.MONTHS_LONG[d.getMonth()]} de ${d.getFullYear()}`
                });
                d = new Date(d.getFullYear(), d.getMonth() + step, 1);
            }
        } else if (g === "semana") {
            const iso = this.cfg.weekStandard === "iso";
            let d = D.startOfWeek(min, this.cfg.weekStartsMonday || iso);
            while (D.key(d) <= D.key(max)) {
                const e = D.addDays(d, 6);
                const wk = D.weekNumber(d, this.cfg.weekStartsMonday, iso);
                out.push({
                    start: d, end: e, label: `S${wk}`,
                    group: `${D.MONTHS_SHORT[d.getMonth()]} ${d.getFullYear()}`,
                    title: `${D.format(d, this.cfg.dateFormat)} a ${D.format(e, this.cfg.dateFormat)}`
                });
                d = D.addDays(d, 7);
            }
        } else {
            for (let d = new Date(min); D.key(d) <= D.key(max); d = D.addDays(d, 1)) {
                out.push({
                    start: d, end: d, label: String(d.getDate()),
                    group: `${D.MONTHS_SHORT[d.getMonth()]} ${d.getFullYear()}`,
                    title: `${D.WEEKDAYS[d.getDay()]}, ${D.format(d, this.cfg.dateFormat)}`
                });
            }
        }
        return out;
    }

    private renderTimeline(): void {
        const wrap = h("div", "tl", undefined, this.mount);
        const top = h("div", "tl-top", undefined, wrap);
        const r = this.getRange();
        h("span", "tl-lbl" + (r ? "" : " ph"), r ? this.rangeText(r) : "Clique ou arraste para escolher o período", top);
        h("div", "sp", undefined, top);
        if (this.cfg.tlGrains) {
            const gs = h("div", "tl-grs", undefined, top);
            const names: [Grain, string][] = [["ano", "Ano"], ["trimestre", "Tri"], ["mes", "Mês"], ["semana", "Sem"], ["dia", "Dia"]];
            names.forEach(([g, n]) => {
                const b = h("button", "tl-gr" + (this.grain() === g ? " on" : ""), n, gs);
                b.onclick = () => { this.grainOverride = g; this.tlScrollPending = true; this.render(); };
            });
        }
        if (this.cfg.showPills && this.cfg.pills.length) wrap.appendChild(this.pills(this.cfg.pills));

        const units = this.tlUnits();
        const sc = h("div", "tl-sc", undefined, wrap);
        const row = h("div", `tl-row g-${this.grain()}`, undefined, sc);
        const sk = r ? D.key(r.start) : "", ek = r ? D.key(r.end) : "";
        const tk = D.key(this.todayRef());
        let lastGroup = "";
        const cells: HTMLElement[] = [];
        const cr = this.getCompare();
        const cs = cr ? D.key(cr.start) : "", ce = cr ? D.key(cr.end) : "";
        const heatVals = this.heatOn() ? units.map(u => this.heatSum(D.key(u.start), D.key(u.end))) : null;
        const hv = heatVals ? heatVals.filter((v): v is number => v !== null) : [];
        const hLo = hv.length ? Math.min(...hv) : 0, hHi = hv.length ? Math.max(...hv) : 0;
        units.forEach((u, i) => {
            const us = D.key(u.start), ue = D.key(u.end);
            let cls = "tl-u";
            if (r && us >= sk && ue <= ek) {
                if (us === sk || (i > 0 && D.key(units[i - 1].start) < sk)) cls += " rs";
                if (ue === ek || (i < units.length - 1 && D.key(units[i + 1].end) > ek)) cls += " re";
                cls += " in";
            }
            if (tk >= us && tk <= ue) cls += " now";
            if (this.isDisabled(u.end) && this.isDisabled(u.start)) cls += " off";
            if (this.grain() === "dia" && this.cfg.dimWeekends && (u.start.getDay() === 0 || u.start.getDay() === 6)) cls += " wk";
            const groupStart = u.group !== lastGroup;
            if (groupStart) cls += " gs";
            lastGroup = u.group;
            const c = h("div", cls, undefined, row);
            c.title = u.title;
            h("div", "tl-g", groupStart ? u.group : "", c);
            h("div", "tl-b", u.label, c);
            c.dataset.i = String(i);
            if (cs && us <= ce && ue >= cs) c.classList.add("cmp");
            if (heatVals) this.paintHeat(c, heatVals[i], hLo, hHi);
            cells.push(c);
        });

        // Clique e arraste: destaca ao vivo e aplica ao soltar.
        const paint = () => {
            if (!this.tlDrag) return;
            const lo = Math.min(this.tlDrag.a, this.tlDrag.b), hi = Math.max(this.tlDrag.a, this.tlDrag.b);
            cells.forEach((c, i) => {
                c.classList.toggle("hv", i >= lo && i <= hi);
                c.classList.toggle("hs", i === lo);
                c.classList.toggle("he", i === hi);
            });
        };
        const finish = () => {
            window.removeEventListener("pointerup", finish);
            if (!this.tlDrag) return;
            const lo = Math.min(this.tlDrag.a, this.tlDrag.b), hi = Math.max(this.tlDrag.a, this.tlDrag.b);
            this.tlDrag = null;
            this.setDraft({ start: units[lo].start, end: units[hi].end }, null);
        };
        row.onpointerdown = (e: PointerEvent) => {
            const cell = (e.target as HTMLElement).closest<HTMLElement>(".tl-u");
            if (!cell || cell.classList.contains("off")) return;
            e.preventDefault();
            const i = +cell.dataset.i;
            let a = i;
            if (e.shiftKey && r && this.rangeMode()) {
                const startIdx = units.findIndex(u => D.key(u.end) >= sk);
                if (startIdx >= 0) a = startIdx;
            }
            this.tlDrag = { a: this.rangeMode() ? a : i, b: i };
            paint();
            window.addEventListener("pointerup", finish);
        };
        row.onpointerover = (e: PointerEvent) => {
            if (!this.tlDrag || !this.rangeMode()) return;
            const cell = (e.target as HTMLElement).closest<HTMLElement>(".tl-u");
            if (!cell || cell.classList.contains("off")) return;
            this.tlDrag.b = +cell.dataset.i;
            paint();
        };
    }

    // ---------- Estilo moderno: cartão com cabeçalho ----------

    private modernFrame(parent: HTMLElement): HTMLElement {
        const frame = h("div", "mf", undefined, parent);
        const head = h("div", "mf-h", undefined, frame);
        const tab = h("div", "mf-t", undefined, head);
        h("span", undefined, this.cfg.title || "Período", tab);
        h("div", "sp", undefined, head);
        const isList = this.cfg.layout === "lista";
        if (isList && this.cfg.listSearch) {
            head.appendChild(iconButton("search", "ib hb" + (this.searchOpen ? " on" : ""), () => {
                this.searchOpen = !this.searchOpen;
                if (!this.searchOpen) this.query = "";
                this.render();
                if (this.searchOpen) this.focusSearch();
            }, "Pesquisar"));
        }
        if (this.cfg.showBizToggle && this.cfg.layout !== "completo") {
            const on = this.bizOnly();
            const bt = h("button", "hchip" + (on ? " on" : ""), "Dias úteis", head);
            bt.title = "Remove sábados, domingos e feriados do filtro";
            bt.onclick = () => { this.bizOverride = !on; if (this.start && this.end) this.commit(); else this.render(); };
        }
        if (!isList && this.cfg.layout !== "botoes") {
            head.appendChild(iconButton("today", "ib hb", () => { this.overlay = "none"; this.goTo(this.todayRef()); this.render(); }, "Ir para hoje"));
        }
        head.appendChild(iconButton("eraser", "ib hb", () => this.clearAll(), "Limpar seleção"));
        if (isList) {
            const anyOpen = this.expanded.size > 0;
            head.appendChild(iconButton(anyOpen ? "collapse" : "expand", "ib hb", () => {
                if (anyOpen) this.expanded.clear(); else this.expandAll();
                this.render();
            }, anyOpen ? "Recolher tudo" : "Expandir tudo"));
        }
        return h("div", "mf-b", undefined, frame);
    }

    // ---------- Layout lista (Ano › Mês › Dia) ----------

    private focusSearch(): void {
        const i = this.root.querySelector<HTMLInputElement>(".lst-search input");
        if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); }
    }

    private tree(): Map<number, Map<number, string[]>> {
        const t = new Map<number, Map<number, string[]>>();
        this.data.keys.forEach(k => {
            const y = +k.slice(0, 4), m = +k.slice(5, 7) - 1;
            if (!t.has(y)) t.set(y, new Map());
            const ym = t.get(y);
            if (!ym.has(m)) ym.set(m, []);
            ym.get(m).push(k);
        });
        return t;
    }

    private expandAll(): void {
        this.tree().forEach((months, y) => {
            this.expanded.add(`y${y}`);
            if (this.cfg.listDepth === "dia") months.forEach((_d, m) => this.expanded.add(`m${y}-${m}`));
        });
    }

    private toggleKeys(keys: string[]): void {
        const all = keys.every(k => this.listSel.has(k));
        if (!this.rangeMode()) {
            this.listSel = all ? new Set() : new Set(keys);
        } else if (all) {
            keys.forEach(k => this.listSel.delete(k));
        } else {
            keys.forEach(k => this.listSel.add(k));
        }
        this.activePreset = null;
        this.commitList();
    }

    private commitList(): void {
        const sel = this.data.keys.filter(k => this.listSel.has(k));
        if (!sel.length) {
            this.start = null; this.end = null;
            this.emit(null);
        } else {
            this.start = D.toDate(sel[0]) || this.start;
            this.end = D.toDate(sel[sel.length - 1]) || this.start;
            const i0 = this.data.keys.indexOf(sel[0]), i1 = this.data.keys.indexOf(sel[sel.length - 1]);
            const contiguous = i1 - i0 + 1 === sel.length;
            if (contiguous) this.emit({ start: this.start, end: this.end });
            else this.emit({ start: this.start, end: this.end }, sel.map(k => D.toDate(k)).filter((d): d is Date => !!d));
        }
        this.render();
    }

    private checkbox(state: "on" | "off" | "mix", parent: HTMLElement): HTMLElement {
        const cb = h("span", "cb " + state, undefined, parent);
        cb.appendChild(icon(state === "mix" ? "minus" : "check"));
        return cb;
    }

    private stateOf(keys: string[]): "on" | "off" | "mix" {
        let n = 0;
        keys.forEach(k => { if (this.listSel.has(k)) n++; });
        return n === 0 ? "off" : n === keys.length ? "on" : "mix";
    }

    private listRow(parent: HTMLElement, level: number, label: string, keys: string[], count: number,
        node: string | null, open: boolean): void {
        const row = h("div", `lr l${level}`, undefined, parent);
        row.style.paddingLeft = `${0.5 + level * 1.5}em`;
        if (node) {
            const t = iconButton(open ? "minus" : "plus", "lx", () => {
                if (open) this.expanded.delete(node); else this.expanded.add(node);
                this.render();
            }, open ? "Recolher" : "Expandir");
            row.appendChild(t);
        } else {
            h("span", "lx sp0", undefined, row);
        }
        const st = this.stateOf(keys);
        const hit = h("div", "lh" + (st !== "off" ? " sel" : ""), undefined, row);
        this.checkbox(st, hit);
        h("span", "ll", label, hit);
        if (this.cfg.listCounts && count > 0) h("span", "lc", `(${count})`, hit);
        hit.onclick = () => this.toggleKeys(keys);
    }

    /** Texto curto que resume a seleção da lista suspensa. */
    private listSummary(): string {
        const sel = this.data.keys.filter(k => this.listSel.has(k));
        if (!sel.length) return "";
        if (sel.length === this.data.keys.length) return "Todas as datas";
        const f = sel[0], l = sel[sel.length - 1];
        const i0 = this.data.keys.indexOf(f), i1 = this.data.keys.indexOf(l);
        const contiguous = i1 - i0 + 1 === sel.length;
        const all = (pred: (k: string) => boolean) => {
            const ks = this.data.keys.filter(pred);
            return ks.length === sel.length && ks.every(k => this.listSel.has(k));
        };
        if (contiguous && f.slice(0, 4) === l.slice(0, 4) && all(k => k.slice(0, 4) === f.slice(0, 4))) return f.slice(0, 4);
        if (contiguous && f.slice(0, 7) === l.slice(0, 7) && all(k => k.slice(0, 7) === f.slice(0, 7))) {
            return `${D.MONTHS_LONG[+f.slice(5, 7) - 1]} de ${f.slice(0, 4)}`;
        }
        if (contiguous) return this.rangeText({ start: D.toDate(f), end: D.toDate(l) });
        const months = new Set(sel.map(k => k.slice(0, 7)));
        return months.size > 1 ? `${sel.length} dias em ${months.size} meses` : `${sel.length} dias selecionados`;
    }

    /**
     * Lista suspensa nativa: menus Ano › Mês do navegador (<select>), que abrem fora da área do visual.
     * Seleção única por menu; para marcar meses ou dias soltos use a lista completa.
     */
    private renderListNative(): void {
        this.actionsVisible = false;
        const wrap = h("div", "cmp nat lnat", undefined, this.mount);
        const row = h("div", "inps", undefined, wrap);
        const tree = this.tree();
        const desc = this.cfg.listOrder === "desc";
        const years = [...tree.keys()].sort((a, b) => desc ? b - a : a - b);

        // Estado atual a partir da seleção: ano inteiro, mês inteiro ou personalizado.
        const sel = this.data.keys.filter(k => this.listSel.has(k));
        let curY = "", curM = "", custom = false;
        if (sel.length) {
            const f = sel[0], l = sel[sel.length - 1];
            const y = +f.slice(0, 4), m = +f.slice(5, 7) - 1;
            const yKeys: string[] = [];
            (tree.get(y) || new Map<number, string[]>()).forEach(ks => yKeys.push(...ks));
            const mKeys = (tree.get(y) && tree.get(y).get(m)) || [];
            const same = (a: string[]) => a.length === sel.length && a[0] === f && a[a.length - 1] === l;
            if (same(yKeys)) curY = String(y);
            else if (same(mKeys)) { curY = String(y); curM = String(m); }
            else custom = true;
        }

        const selBox = (title: string) => {
            const b = h("label", "inp sel", undefined, row);
            b.appendChild(icon("cal"));
            const s = h("select", "nd-sel", undefined, b);
            s.title = title;
            this.nativeZoom(s);
            return s;
        };
        const opt = (s: HTMLSelectElement, value: string, text: string) => {
            const o = h("option", undefined, text, s);
            o.value = value;
            return o;
        };

        const ys = selBox("Ano");
        opt(ys, "", "Todos os anos");
        if (custom) {
            const o = opt(ys, "__custom", "Personalizado");
            o.disabled = true;
        }
        years.forEach(y => opt(ys, String(y), String(y)));
        ys.value = custom ? "__custom" : curY;
        ys.onchange = () => {
            if (!ys.value) { this.clearAll(); return; }
            const y = +ys.value;
            const ks: string[] = [];
            tree.get(y).forEach(k => ks.push(...k));
            this.listSel = new Set(ks);
            this.activePreset = null;
            this.commitList();
        };

        const ms = selBox("Mês");
        const yNum = curY ? +curY : null;
        opt(ms, "", yNum ? "Ano inteiro" : "Mês");
        if (yNum !== null && tree.get(yNum)) {
            [...tree.get(yNum).keys()].sort((a, b) => desc ? b - a : a - b)
                .forEach(m => opt(ms, String(m), D.MONTHS_LONG[m]));
        }
        ms.disabled = yNum === null;
        ms.value = curM;
        ms.onchange = () => {
            if (yNum === null) return;
            const months = tree.get(yNum);
            const ks: string[] = [];
            if (!ms.value) months.forEach(k => ks.push(...k));
            else ks.push(...(months.get(+ms.value) || []));
            this.listSel = new Set(ks);
            this.activePreset = null;
            this.commitList();
        };

        const keys = this.cfg.showPills ? this.cfg.pills : [];
        if (keys.length) {
            const ps = selBox("Atalhos");
            opt(ps, "", "Atalhos");
            keys.forEach(k => opt(ps, k, presetLabel(this.cfg, k)));
            ps.value = this.activePreset && keys.indexOf(this.activePreset as PresetKey) >= 0 ? this.activePreset : "";
            ps.onchange = () => { if (ps.value) this.choosePreset(ps.value as PresetKey); };
        }
    }

    private renderList(): void {
        if (this.cfg.listDropdown && this.cfg.listNative) { this.renderListNative(); return; }
        if (!this.expandInit && this.data.keys.length) {
            this.expandInit = true;
            const last = this.data.keys[this.data.keys.length - 1];
            this.expanded.add(`y${+last.slice(0, 4)}`);
        }
        const wrap = h("div", "lst" + (this.cfg.listDropdown ? " dd-mode" : ""), undefined, this.mount);
        let host: HTMLElement = wrap;
        if (this.cfg.listDropdown) {
            const bar = h("button", "dd-bar" + (this.ddOpen ? " open" : ""), undefined, wrap);
            bar.appendChild(icon("cal"));
            const sum = this.listSummary();
            h("span", "dd-txt" + (sum ? "" : " ph"), sum || "Selecionar período", bar);
            bar.appendChild(icon(this.ddOpen ? "up" : "down"));
            bar.onclick = () => { this.ddOpen = !this.ddOpen; this.render(); };
            if (!this.ddOpen) return;
            const back = h("div", "dd-back", undefined, wrap);
            back.onclick = () => { this.ddOpen = false; this.render(); };
            host = h("div", "dd-panel", undefined, wrap);
            host.tabIndex = -1;
            host.onkeydown = (e: KeyboardEvent) => { if (e.key === "Escape") { this.ddOpen = false; this.render(); } };
        }
        const showSearch = this.cfg.listSearch && (this.cfg.skin === "minimal" || !this.cfg.showHeader || this.searchOpen);
        if (showSearch) {
            const sb = h("label", "lst-search", undefined, host);
            sb.appendChild(icon("search"));
            const inp = h("input", undefined, undefined, sb);
            inp.type = "text";
            inp.placeholder = "Pesquisar ano, mês ou dia";
            inp.value = this.query;
            inp.oninput = () => {
                this.query = inp.value;
                this.render();
                this.focusSearch();
            };
        }
        if (this.cfg.showPills && this.cfg.pills.length) host.appendChild(this.pills(this.cfg.pills));
        const sc = h("div", "lst-sc", undefined, host);
        const q = D.norm(this.query.trim());
        const tree = this.tree();
        const years = [...tree.keys()].sort((a, b) => this.cfg.listOrder === "desc" ? b - a : a - b);

        if (this.cfg.listSelectAll && !q) {
            this.listRow(sc, 0, "Selecionar tudo", this.data.keys, 0, null, false);
            sc.lastElementChild.classList.add("all");
        }
        years.forEach(y => {
            const months = tree.get(y);
            const yMatch = !q || String(y).indexOf(q) >= 0;
            const mList = [...months.keys()].sort((a, b) => this.cfg.listOrder === "desc" ? b - a : a - b)
                .filter(m => yMatch || D.norm(D.MONTHS_LONG[m]).indexOf(q) >= 0 ||
                    (this.cfg.listDepth === "dia" && months.get(m).some(k => D.format(D.toDate(k), this.cfg.dateFormat).indexOf(q) >= 0)));
            if (!mList.length) return;
            const yKeys: string[] = [];
            months.forEach(ks => yKeys.push(...ks));
            const yOpen = !!q || this.expanded.has(`y${y}`);
            this.listRow(sc, 0, String(y), yKeys, months.size, `y${y}`, yOpen);
            if (!yOpen) return;
            mList.forEach(m => {
                const ks = months.get(m);
                const node = this.cfg.listDepth === "dia" ? `m${y}-${m}` : null;
                const mOpen = !!node && (!!q && !yMatch || this.expanded.has(node));
                this.listRow(sc, 1, D.MONTHS_LONG[m], ks, this.cfg.listDepth === "dia" ? ks.length : 0, node, mOpen);
                if (!mOpen) return;
                ks.filter(k => !q || yMatch || D.norm(D.MONTHS_LONG[m]).indexOf(q) >= 0 ||
                    D.format(D.toDate(k), this.cfg.dateFormat).indexOf(q) >= 0)
                    .forEach(k => {
                        const d = D.toDate(k);
                        const lbl = `${String(d.getDate()).padStart(2, "0")} · ${D.WEEKDAYS[d.getDay()].toLowerCase()}`;
                        this.listRow(sc, 2, lbl, [k], 0, null, false);
                        if (this.cfg.showHolidays && this.data.holidays.has(k)) sc.lastElementChild.classList.add("hol");
                    });
            });
        });
        if (!sc.firstChild) h("div", "lst-empty", "Nada encontrado", sc);
    }

    // ---------- Blocos ----------

    private sidebar(): HTMLElement {
        const side = h("aside", "side");
        if (this.cfg.showRangeToggle) {
            const tg = h("div", "tg", undefined, side);
            h("span", "sw" + (this.rangeMode() ? " on" : ""), undefined, tg);
            h("span", undefined, "Intervalo de datas", tg);
            tg.onclick = () => {
                this.rangeOverride = !this.rangeMode();
                if (!this.rangeMode() && this.start) this.end = this.start;
                this.render();
            };
        }
        if (this.cfg.showBizToggle) {
            const tb = h("div", "tg", undefined, side);
            h("span", "sw" + (this.bizOnly() ? " on" : ""), undefined, tb);
            h("span", undefined, "Só dias úteis", tb);
            tb.title = "Remove sábados, domingos e feriados do filtro";
            tb.onclick = () => {
                this.bizOverride = !this.bizOnly();
                if (this.start && this.end) this.commit(); else this.render();
            };
        }
        if (this.cfg.showCompare) side.appendChild(this.compareControl());
        this.cfg.presets.forEach(k => {
            const b = h("button", "pr" + (this.activePreset === k ? " on" : ""), presetLabel(this.cfg, k), side);
            b.onclick = () => this.choosePreset(k);
        });
        if (this.cfg.showNDays) {
            h("div", "sp nd-sp", undefined, side);
            side.appendChild(this.nDays("até hoje", true));
            side.appendChild(this.nDays("a partir de hoje", false));
        }
        return side;
    }

    /** "Últimos N" / "Próximos N" com unidade (dias, semanas, meses, anos). */
    private nDays(label: string, back: boolean): HTMLElement {
        const row = h("div", "nd");
        const inp = h("input", undefined, undefined, row);
        inp.type = "number";
        inp.min = "1";
        inp.placeholder = "-";
        inp.value = back ? this.nBack : this.nFwd;
        const col = h("div", "nd-c", undefined, row);
        const unit = h("select", "nd-u", undefined, col);
        (Object.keys(D.UNIT_LABELS) as D.Unit[]).forEach(u => {
            const o = h("option", undefined, D.UNIT_LABELS[u], unit);
            o.value = u;
        });
        unit.value = back ? this.nBackUnit : this.nFwdUnit;
        h("span", undefined, label, col);
        const go = () => {
            const n = parseInt(inp.value, 10);
            if (back) { this.nBack = inp.value; this.nBackUnit = unit.value as D.Unit; }
            else { this.nFwd = inp.value; this.nFwdUnit = unit.value as D.Unit; }
            if (!n || n < 1) return;
            this.setDraft(D.lastN(this.todayRef(), n, unit.value as D.Unit, back, relOpts(this.cfg)), back ? "nBack" : "nFwd");
        };
        inp.onchange = go;
        unit.onchange = go;
        inp.onkeydown = (e) => { if (e.key === "Enter") inp.blur(); };
        return row;
    }

    /** Seletor "Comparar com" + resumo do período de comparação. */
    private compareControl(compact = false): HTMLElement {
        const box = h("div", "cmpc" + (compact ? " compact" : ""));
        const lab = h("label", "cmpc-l", undefined, box);
        h("span", "cmpc-sw", undefined, lab);
        h("span", undefined, "Comparar com", lab);
        const sel = h("select", "cmpc-s", undefined, box);
        COMPARE_MODES.forEach(([v, t]) => { const o = h("option", undefined, v === "nenhum" ? "Nada" : t, sel); o.value = v; });
        sel.value = this.compareMode();
        sel.onchange = () => this.setCompareMode(sel.value as CompareMode);
        const mode = this.compareMode();
        if (mode === "personalizado") {
            const b = h("button", "btn soft cmpc-b" + (this.editCmp ? " on" : ""),
                this.editCmp ? (this.cmpPending ? "Clique no fim" : "Clique no início") : "Escolher período", box);
            b.title = "Os próximos cliques no calendário definem o período de comparação";
            b.onclick = () => { this.editCmp = !this.editCmp; this.cmpPending = null; this.render(); };
        }
        const cr = this.getCompare();
        if (mode !== "nenhum") {
            h("div", "cmpc-t" + (cr ? "" : " ph"), cr ? D.format(cr.start, this.cfg.dateFormat) + "  →  " + D.format(cr.end, this.cfg.dateFormat)
                : (mode === "personalizado" ? "Escolha o período de comparação" : "Selecione um período"), box);
        }
        return box;
    }

    private todayBtn(parent: HTMLElement): void {
        const b = h("button", "btn soft", "Ir para hoje", parent);
        b.onclick = () => { this.overlay = "none"; this.goTo(this.todayRef()); this.render(); };
    }

    private clearBtn(parent: HTMLElement): void {
        const b = h("button", "btn out", "Limpar", parent);
        b.onclick = () => this.clearAll();
    }

    private applyBtn(parent: HTMLElement): void {
        const b = h("button", "btn pri", "Aplicar", parent);
        b.disabled = !this.start;
        b.onclick = () => { if (this.start) { if (!this.end) this.end = this.start; this.commit(); } };
    }

    private actions(): HTMLElement {
        const bar = h("div", "acts");
        if (this.cfg.showTodayButton) this.todayBtn(bar);
        h("div", "sp", undefined, bar);
        this.clearBtn(bar);
        if (!this.immediate()) this.applyBtn(bar);
        return bar;
    }

    private inputs(): HTMLElement {
        const row = h("div", "inps");
        const mk = (val: Date | null, which: "s" | "e", active: boolean) => {
            const w = h("label", "inp" + (active ? " act" : ""), undefined, row);
            w.appendChild(icon("cal"));
            const i = h("input", undefined, undefined, w);
            i.type = "text";
            i.placeholder = this.cfg.dateFormat.toLowerCase();
            i.value = D.format(val, this.cfg.dateFormat);
            i.onkeydown = (e) => { if (e.key === "Enter") i.blur(); };
            i.onchange = () => {
                const d = D.parse(i.value, this.cfg.dateFormat);
                if (!d) { this.render(); return; }
                if (which === "s" || !this.rangeMode()) {
                    this.start = d;
                    if (!this.rangeMode() || (this.end && D.key(this.end) < D.key(d))) this.end = d;
                } else {
                    this.end = d;
                    if (!this.start || D.key(this.start) > D.key(d)) this.start = d;
                }
                this.activePreset = null;
                this.goTo(d);
                if (this.start && this.end && this.immediate()) this.commit(); else this.render();
            };
        };
        const waitingEnd = this.rangeMode() && !!this.start && !this.end;
        mk(this.start, "s", !waitingEnd);
        if (this.rangeMode()) mk(this.end, "e", waitingEnd);
        return row;
    }

    private pills(keys: PresetKey[], align?: string): HTMLElement {
        const row = h("div", `pills-row a-${align || this.cfg.pillsAlign}`);
        const track = h("div", `pills s-${this.cfg.pillShape}`, undefined, row);
        keys.forEach(k => {
            const b = h("button", `pill s-${this.cfg.pillShape}` + (this.activePreset === k ? " on" : ""),
                presetLabel(this.cfg, k), track);
            b.onclick = () => this.choosePreset(k);
        });
        return row;
    }

    /** avail = largura disponível em em. */
    private calendars(avail: number): HTMLElement {
        const wrap = h("div", "cals");
        if (this.overlay !== "none") {
            wrap.appendChild(this.overlayPanel());
            return wrap;
        }
        const count = this.cfg.months >= 2 && avail >= 40 ? 2 : 1;
        for (let i = 0; i < count; i++) {
            const d = new Date(this.viewY, this.viewM + i, 1);
            wrap.appendChild(this.monthBlock(d.getFullYear(), d.getMonth(), i === 0, i === count - 1));
        }
        return wrap;
    }

    private overlayPanel(): HTMLElement {
        const panel = h("div", "ovl");
        const head = h("div", "mh", undefined, panel);
        const isYear = this.overlay === "year";
        head.appendChild(iconButton("left", "ib", () => {
            if (isYear) this.yearBase -= 12; else this.viewY--;
            this.render();
        }));
        const title = h("button", "dd", isYear ? `${this.yearBase} – ${this.yearBase + 11}` : String(this.viewY), head);
        title.onclick = () => {
            if (!isYear) { this.overlay = "year"; this.yearBase = this.viewY - 5; this.render(); }
        };
        head.appendChild(iconButton("right", "ib", () => {
            if (isYear) this.yearBase += 12; else this.viewY++;
            this.render();
        }));
        head.appendChild(iconButton("close", "ib", () => { this.overlay = "none"; this.render(); }, "Fechar"));

        const grid = h("div", "og" + (isYear ? " y" : ""), undefined, panel);
        if (isYear) {
            for (let y = this.yearBase; y < this.yearBase + 12; y++) {
                const b = h("button", "ob" + (y === this.viewY ? " on" : ""), String(y), grid);
                b.onclick = () => { this.viewY = y; this.overlay = "month"; this.render(); };
            }
        } else {
            D.MONTHS_SHORT.forEach((m, i) => {
                const b = h("button", "ob" + (i === this.viewM ? " on" : ""), m, grid);
                b.onclick = () => { this.viewM = i; this.overlay = "none"; this.render(); };
            });
        }
        return panel;
    }

    private monthBlock(y: number, m: number, first: boolean, last: boolean): HTMLElement {
        const block = h("div", "mon");
        const head = h("div", "mh", undefined, block);
        if (first) head.appendChild(iconButton("left", "ib", () => this.shift(-1), "Mês anterior"));
        else h("div", "ibs", undefined, head);
        const c = h("div", "c", undefined, head);
        if (first) {
            const mb = h("button", "dd", D.MONTHS_SHORT[m], c);
            mb.appendChild(icon("down"));
            mb.onclick = () => { this.overlay = "month"; this.render(); };
            const yb = h("button", "dd", String(y), c);
            yb.appendChild(icon("down"));
            yb.onclick = () => { this.overlay = "year"; this.yearBase = y - 5; this.render(); };
        } else {
            h("span", "mt", `${D.MONTHS_SHORT[m]} ${y}`, c);
        }
        if (last) head.appendChild(iconButton("right", "ib", () => this.shift(1), "Próximo mês"));
        else h("div", "ibs", undefined, head);

        const monday = this.cfg.weekStartsMonday;
        const wd = h("div", "wd", undefined, block);
        const names = monday ? [...D.WEEKDAYS.slice(1), D.WEEKDAYS[0]] : D.WEEKDAYS;
        names.forEach(n => h("span", undefined, n, wd));

        const grid = h("div", "dg", undefined, block);
        let offset = new Date(y, m, 1).getDay();
        if (monday) offset = (offset + 6) % 7;
        for (let i = 0; i < offset; i++) h("div", "dc blank", undefined, grid);

        const sk = this.start ? D.key(this.start) : "";
        const ek = this.end ? D.key(this.end) : "";
        const tk = D.key(this.todayRef());
        const days = new Date(y, m + 1, 0).getDate();
        const ex = this.extras.map(x => [D.key(x.start), D.key(x.end)]);
        const cr = this.getCompare();
        const cs = cr ? D.key(cr.start) : "", ce = cr ? D.key(cr.end) : "";
        const heat = this.heatOn() && this.heatPrefix ? this.heatPrefix : null;
        for (let day = 1; day <= days; day++) {
            const d = new Date(y, m, day);
            const k = D.key(d);
            const cell = h("div", "dc", undefined, grid);
            cell.dataset.k = k;
            h("span", "dn", String(day), cell);
            const dow = d.getDay();
            if (this.cfg.dimWeekends && (dow === 0 || dow === 6)) cell.classList.add("wk");
            if (this.cfg.showHolidays && this.data.holidays.has(k)) {
                cell.classList.add("hol");
                cell.title = "Feriado";
            }
            if (k === tk) cell.classList.add("today");
            if (sk && k === sk) cell.classList.add("rs");
            if (sk && (k === ek || (!ek && k === sk))) cell.classList.add("re");
            if (sk && ek && k > sk && k < ek) cell.classList.add("in");
            ex.forEach(([a, b]) => {
                if (k === a) cell.classList.add("rs");
                if (k === b) cell.classList.add("re");
                if (k > a && k < b) cell.classList.add("in");
            });
            if (cs && k >= cs && k <= ce) {
                cell.classList.add("cmp");
                if (k === cs) cell.classList.add("cs");
                if (k === ce) cell.classList.add("ce");
            }
            if (heat) this.paintHeat(cell, this.heatSum(k, k), heat.min, heat.max);
            if (this.isDisabled(d)) {
                cell.classList.add("out");
                continue;
            }
            cell.onclick = (e: MouseEvent) => this.pickDay(d, e.ctrlKey || e.metaKey);
            cell.onmouseenter = () => this.hover(k);
        }
        // Completa 6 semanas para os meses ficarem alinhados lado a lado.
        for (let i = offset + days; i < 42; i++) h("div", "dc blank", undefined, grid);
        return block;
    }

    private hover(k: string): void {
        if (!(this.rangeMode() && this.start && !this.end)) return;
        const sk = D.key(this.start);
        const lo = k < sk ? k : sk, hi = k < sk ? sk : k;
        this.root.querySelectorAll<HTMLElement>(".dc[data-k]").forEach(el => {
            const x = el.dataset.k;
            el.classList.toggle("hv", x > lo && x < hi);
            el.classList.toggle("hs", x === lo && lo !== hi);
            el.classList.toggle("he", x === hi && lo !== hi);
        });
    }

    private rangeText(r: D.Range): string {
        const f = this.cfg.dateFormat;
        if (this.extras.length && D.sameRange(r, this.getRange())) return `${this.extras.length + 1} períodos · ${D.format(r.start, f)}  →  ${D.format(r.end, f)}`;
        return D.key(r.start) === D.key(r.end) ? D.format(r.start, f) : `${D.format(r.start, f)}  →  ${D.format(r.end, f)}`;
    }
}
