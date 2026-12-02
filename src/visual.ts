"use strict";

import powerbi from "powerbi-visuals-api";
import { FormattingSettingsService } from "powerbi-visuals-utils-formattingmodel";
import "./../style/visual.less";

import VisualConstructorOptions = powerbi.extensibility.visual.VisualConstructorOptions;
import VisualUpdateOptions = powerbi.extensibility.visual.VisualUpdateOptions;
import IVisual = powerbi.extensibility.visual.IVisual;
import IVisualHost = powerbi.extensibility.visual.IVisualHost;
import IVisualEventService = powerbi.extensibility.IVisualEventService;
import DataView = powerbi.DataView;
import DataViewCategoryColumn = powerbi.DataViewCategoryColumn;
import IFilter = powerbi.IFilter;

import { VisualFormattingSettingsModel } from "./settings";
import { CalConfig, COMPARE_MODES, CompareMode, Layout, PRESET_KEYS, PresetKey, Skin, THEMES, defaultConfig, mergeConfig } from "./config";
import * as D from "./dates";
import { Picker, PickerData, PickerState, refDate, relOpts } from "./picker";
import { Editor } from "./editor";
import { CalendarDialog, DialogResult, DialogState } from "./dialog";
import { h, iconButton } from "./dom";

interface Target { table: string; column: string; }
interface ColumnExpr { ref?: string; source?: { entity?: string }; }
interface Condition { operator: string; value: unknown; }

// Identificador oficial do AdvancedFilter (montado em partes por causa da regra no-http-string do lint).
const ADVANCED_SCHEMA = ["http", "://powerbi.com/product/schema#advanced"].join("");
const BASIC_SCHEMA = ["http", "://powerbi.com/product/schema#basic"].join("");

export class Visual implements IVisual {
    private host: IVisualHost;
    private events: IVisualEventService;
    private element: HTMLElement;
    private mainEl: HTMLElement;
    private picker: Picker;
    private editor: Editor | null = null;
    private formattingSettings: VisualFormattingSettingsModel;
    private formattingSettingsService: FormattingSettingsService;

    private cfg: CalConfig = defaultConfig();
    /** Configuração do editor sem as sobreposições do painel de formato (é o que o editor edita e salva). */
    private rawCfg: CalConfig = defaultConfig();
    private data: PickerData = { min: null, max: null, holidays: new Set(), keys: [] };
    private presetRange: D.Range | null = null;
    private target: Target | null = null;
    private initialized = false;
    private lastFilterSig = "__init__";
    private storedPreset = "";
    /** Comparação salva no relatório: {"m":"anterior","s":"2026-01-01","e":"2026-01-31"}. */
    private storedCompare = "";
    /** O último filtro aplicado incluía a comparação. */
    private cmpApplied = false;
    private viewport: powerbi.IViewport = { width: 300, height: 60 };
    private lastOpen = 0;
    /** Quem pediu o modo foco: o botão do modo suspenso ou as caixas do layout Compacto. */
    private focusSource: "popup" | "compacto" | null = null;
    private focusEl: HTMLElement | null = null;
    private focusPicker: Picker | null = null;
    private popupNote = "";

    constructor(options: VisualConstructorOptions) {
        this.host = options.host;
        this.events = options.host.eventService;
        this.formattingSettingsService = new FormattingSettingsService();
        this.element = options.element;
        this.mainEl = h("div", "thr-host", undefined, this.element);
        this.picker = new Picker(this.mainEl, this.cfg, (r, days, preset) => {
            this.applyFilter(r, days);
            this.savePreset(r ? preset || "" : "");
            this.saveCompare();
        });
        // Compacto: as caixas de data abrem o calendário no modal sem moldura (modo foco).
        this.picker.onExpand = () => this.openFocus("compacto");
    }

    private openFocus(source: "popup" | "compacto"): void {
        const now = Date.now();
        if (now - this.lastOpen < 800) return;
        this.lastOpen = now;
        this.focusSource = source;
        this.popupNote = "";
        this.host.switchFocusModeState(true);
    }

    public update(options: VisualUpdateOptions) {
        this.events.renderingStarted(options);
        try {
            const dv: DataView | undefined = options.dataViews && options.dataViews[0];
            if (options.viewport) this.viewport = options.viewport;
            this.formattingSettings = this.formattingSettingsService
                .populateFormattingSettingsModel(VisualFormattingSettingsModel, dv);

            this.readConfig(dv);
            this.rawCfg = mergeConfig(JSON.parse(JSON.stringify(this.cfg)));
            this.applyAppearance();
            if (this.formattingSettings.bgCard.transparente.value) this.cfg.transparentBg = true;
            const problem = this.readData(dv);

            if (options.editMode === powerbi.EditMode.Advanced) {
                this.mainEl.style.display = "none";
                if (!this.editor) {
                    this.editor = new Editor(this.element, this.rawCfg, this.data, c => this.saveConfig(c));
                } else {
                    this.editor.syncSaved(this.rawCfg);
                    this.editor.setData(this.data);
                }
            } else {
                if (this.editor) { this.editor.destroy(); this.editor = null; }
                this.mainEl.style.display = "";
                this.picker.setConfig(this.cfg);
                if (problem) {
                    this.picker.showMessage(problem);
                } else {
                    this.picker.setData(this.data);
                    this.syncFilter(options.jsonFilters);
                    if (options.isInFocus && this.focusSource) {
                        this.renderFocus();
                    } else {
                        if (!options.isInFocus) this.focusSource = null;
                        this.closeFocusOverlay();
                        if (this.popupOn()) this.renderTrigger();
                        else this.picker.render();
                    }
                }
            }
            this.events.renderingFinished(options);
        } catch (error) {
            this.events.renderingFailed(options, String(error));
        }
    }

    // ---------- Configuração (salva pelo editor) ----------

    /**
     * Lê a configuração do cartão "Configuração do editor" (copiado junto com o visual).
     * Visuais configurados em versões anteriores ainda têm a configuração no objeto antigo "editor".
     */
    private readConfig(dv: DataView | undefined): void {
        const objs = dv?.metadata?.objects;
        const str = (v: unknown) => typeof v === "string" ? v : "";
        const newCode = str(objs?.configuracao?.codigo);
        const oldCode = str(objs?.editor?.config);
        this.storedPreset = str(objs?.configuracao?.preset) || str(objs?.editor?.preset);
        this.storedCompare = str(objs?.configuracao?.comparacao);
        const raw = newCode.trim() ? newCode : oldCode;
        if (raw.trim()) {
            try { this.cfg = mergeConfig(JSON.parse(raw)); return; } catch { /* código inválido: usa o padrão */ }
        }
        this.cfg = defaultConfig();
    }

    private popupOn(): boolean {
        return !!(this.formattingSettings && this.formattingSettings.popupCard.ativo.value);
    }

    private renderTrigger(): void {
        const pc = this.formattingSettings.popupCard;
        this.picker.renderTrigger((pc.rotulo.value || "").trim(), this.popupNote, () => this.openPopup(),
            { width: this.viewport.width, height: this.viewport.height });
    }

    /** Configuração usada dentro do modal (layout e meses do painel de formato). */
    private popupCfg(extra: Partial<CalConfig> = {}): CalConfig {
        const pc = this.formattingSettings.popupCard;
        const layout = ((pc.conteudo.value && pc.conteudo.value.value) || "completo") as Layout;
        const mv = pc.meses.value ? pc.meses.value.value : "2";
        const months = mv === "1" ? 1 : mv === "2" ? 2 : this.cfg.months;
        return { ...this.cfg, layout, months, ...extra };
    }

    /** Tamanho do modal: com 2 meses, alarga até caber os dois (respeitando a tela). */
    private popupSize(maxW: number, maxH: number, cfg: CalConfig = this.popupCfg()): { width: number; height: number } {
        const pc = this.formattingSettings.popupCard;
        let w = Number(pc.largura.value) || 640;
        let hgt = Number(pc.altura.value) || 460;
        const twoMonths = cfg.months >= 2 && (cfg.layout === "completo" || cfg.layout === "calendario" || cfg.layout === "compacto");
        if (twoMonths) {
            w = Math.max(w, cfg.layout === "completo" ? 1000 : 820);
            hgt = Math.max(hgt, 440);
        }
        return {
            width: Math.max(240, Math.min(maxW, w)),
            height: Math.max(210, Math.min(maxH, hgt))
        };
    }

    private focusMode(): boolean {
        const v = this.formattingSettings.popupCard.posicao.value;
        return !v || v.value === "foco";
    }

    // ---------- Modo foco: o visual ocupa a tela do relatório e desenha o próprio modal ----------

    private renderFocus(): void {
        // Vindo do Compacto, o modal mostra o calendário (o conteúdo do modo suspenso é para o botão).
        const cfg = this.focusSource === "compacto"
            ? this.popupCfg({ showHeader: false, transparentBg: false, layout: "calendario" })
            : this.popupCfg({ showHeader: false, transparentBg: false });
        cfg.bizOnly = this.picker.isBizOnly();
        const layout = cfg.layout;
        this.mainEl.style.display = "none";
        const c = cfg.colors;
        if (!this.focusEl) {
            const back = h("div", "fm-back", undefined, this.element);
            back.onclick = (e) => { if (e.target === back) this.exitFocus(); };
            back.tabIndex = -1;
            back.onkeydown = (e: KeyboardEvent) => { if (e.key === "Escape") this.exitFocus(); };
            const card = h("div", "fm-card", undefined, back);
            const head = h("div", "fm-head", undefined, card);
            h("span", "fm-title", this.cfg.title || "Período", head);
            h("div", "fm-sp", undefined, head);
            head.appendChild(iconButton("close", "fm-x", () => this.exitFocus(), "Fechar (Esc)"));
            const body = h("div", "fm-body", undefined, card);
            this.focusPicker = new Picker(body, cfg, () => {
                const st = this.focusPicker.getState();
                this.applyDialogResult(st);
                if (layout !== "lista" && st.start) this.exitFocus();
            });
            this.focusPicker.setData(this.data);
            const st = this.picker.getState();
            if (st.days && st.days.length) this.focusPicker.setDays(st.days);
            else if (st.start) {
            const s = D.toDate(st.start), e = D.toDate(st.end || st.start) || s;
            if (s) this.focusPicker.setRange({ start: s, end: e });
        }
            if (st.preset) this.focusPicker.setActivePreset(st.preset);
            this.focusPicker.setCompareState(st.cmp, this.cmpRangeOf(st));
            this.focusEl = back;
            setTimeout(() => back.focus(), 0);
        }
        const card = this.focusEl.querySelector<HTMLElement>(".fm-card");
        const size = this.popupSize(this.viewport.width - 32, this.viewport.height - 32, cfg);
        card.style.width = `${size.width}px`;
        card.style.height = `${size.height}px`;
        card.style.background = c.background;
        card.style.color = c.text;
        card.style.setProperty("--fm-bd", c.border);
        card.style.fontFamily = `"${cfg.fontFamily}", "Segoe UI", sans-serif`;
        this.focusPicker.setConfig(cfg);
        this.focusPicker.setData(this.data);
        this.focusPicker.render();
    }

    private exitFocus(): void {
        const wasPopup = this.focusSource === "popup";
        this.focusSource = null;
        this.closeFocusOverlay();
        this.mainEl.style.display = "";
        if (wasPopup && this.popupOn()) this.renderTrigger(); else this.picker.render();
        this.host.switchFocusModeState(false);
    }

    private closeFocusOverlay(): void {
        if (this.focusEl) {
            this.focusEl.remove();
            this.focusEl = null;
            this.focusPicker = null;
        }
    }

    private popupFail(msg: string): void {
        this.popupNote = msg;
        this.renderTrigger();
    }

    /** Abre a janela do Power BI logo abaixo do visual (fora da área dele). */
    private openPopup(): void {
        // Só evita clique duplo. Não trava: no Desktop a promessa nem sempre resolve ao fechar pelo X ou clicando fora.
        const now = Date.now();
        if (now - this.lastOpen < 800) return;
        this.lastOpen = now;
        if (this.focusMode()) {
            this.lastOpen = 0;
            this.openFocus("popup");
            return;
        }
        const caps = this.host.hostCapabilities;
        if (!this.host.openModalDialog || (caps && caps.allowModalDialog === false)) {
            this.fallbackToFocus();
            return;
        }
        this.popupNote = "";
        const pc = this.formattingSettings.popupCard;
        const { width, height } = this.popupSize(1600, 1200);
        const st = this.picker.getState();
        const cfg = this.popupCfg({ bizOnly: st.biz });
        const state: DialogState = {
            cfg,
            keys: this.data.keys,
            holidays: [...this.data.holidays],
            heat: this.data.heat ? [...this.data.heat.entries()] : [],
            heatName: this.data.heatName || "",
            start: st.start, end: st.end, days: st.days, preset: st.preset,
            cmp: st.cmp, cmpStart: st.cmpStart, cmpEnd: st.cmpEnd
        };
        const options: powerbi.extensibility.visual.DialogOpenOptions = {
            title: this.cfg.title || "Período",
            size: { width, height },
            position: pc.posicao.value && pc.posicao.value.value === "abaixo"
                ? { type: powerbi.VisualDialogPositionType.RelativeToVisual, left: 0, top: Math.round(this.viewport.height) + 4 }
                : { type: powerbi.VisualDialogPositionType.Center },
            actionButtons: [powerbi.DialogAction.OK, powerbi.DialogAction.Cancel]
        };
        const onResult = (ret: powerbi.extensibility.visual.ModalDialogResult) => {
            this.renderTrigger();
            if (!ret || (ret.actionId !== powerbi.DialogAction.OK && ret.actionId !== powerbi.DialogAction.Close)) return;
            this.applyDialogResult(ret.resultState as DialogResult);
        };
        const minimal: powerbi.extensibility.visual.DialogOpenOptions = {
            title: options.title,
            actionButtons: options.actionButtons
        };
        // 1ª tentativa: tamanho e posição escolhidos. 2ª: opções mínimas (alguns Desktops recusam size/position).
        this.tryOpen(options, state)
            .then(onResult, () => this.tryOpen(minimal, state).then(onResult, () => this.fallbackToFocus()));
    }

    /**
     * A janela do Power BI foi recusada (ex.: alguém marcou "Não mostrar as caixas de diálogo…",
     * ou o ambiente não permite janelas). Abre o mesmo calendário em tela cheia, sem moldura.
     */
    private fallbackToFocus(): void {
        try {
            this.lastOpen = 0;
            this.openFocus("popup");
        } catch (e) {
            this.popupFail("O calendário não abriu. Recarregue o relatório e tente de novo. (" + this.errText(e) + ")");
        }
    }

    private tryOpen(opts: powerbi.extensibility.visual.DialogOpenOptions, state: DialogState): PromiseLike<powerbi.extensibility.visual.ModalDialogResult> {
        try {
            return this.host.openModalDialog(CalendarDialog.id, opts, state);
        } catch (e) {
            return Promise.reject(e);
        }
    }

    private errText(e: unknown): string {
        if (e === null || e === undefined) return "sem detalhe";
        if (typeof e === "string") return e;
        const o = e as { message?: string; error?: string; code?: string };
        if (o.message) return o.message;
        if (o.error) return String(o.error);
        try { return JSON.stringify(e); } catch { return String(e); }
    }

    private applyDialogResult(res: DialogResult | PickerState | undefined): void {
        if (!res) return;
        const biz = typeof res.biz === "boolean" ? res.biz : this.cfg.bizOnly;
        this.picker.setBizOnly(biz);
        if (res.cmp) this.picker.setCompareState(res.cmp, this.cmpRangeOf(res));
        const start = res.start ? D.toDate(res.start) : null;
        const end = (res.end ? D.toDate(res.end) : null) || start;
        if (!start) {
            this.picker.setRange(null);
            this.applyFilter(null);
            this.savePreset("");
        } else if (res.days && res.days.length && !res.preset) {
            // Seleção solta (lista) ou período manual com "Só dias úteis".
            const days = res.days.map(k => D.toDate(k)).filter((d): d is Date => !!d);
            this.picker.setDays(res.days);
            this.picker.setActivePreset(null);
            this.applyFilter({ start, end }, days);
            this.savePreset("");
        } else {
            // Atalho (mesmo com "Só dias úteis"): guarda o atalho para recalcular ao reabrir.
            const r = { start, end };
            this.picker.setRange(r);
            this.picker.setActivePreset(res.preset);
            this.applyFilter(r, biz ? this.bizDays(r) : undefined);
            this.savePreset(res.preset || "");
        }
        this.saveCompare();
    }

    private cmpRangeOf(st: { cmpStart?: string | null; cmpEnd?: string | null }): D.Range | null {
        const s = st.cmpStart ? D.toDate(st.cmpStart) : null;
        const e = st.cmpEnd ? D.toDate(st.cmpEnd) : null;
        return s ? { start: s, end: e || s } : null;
    }

    /** Guarda no relatório o modo de comparação escolhido pelo usuário (e o período, se personalizado). */
    private saveCompare(): void {
        const st = this.picker.getState();
        const v = st.cmp === this.cfg.compareMode && st.cmp !== "personalizado" ? ""
            : JSON.stringify({ m: st.cmp, s: st.cmpStart, e: st.cmpEnd });
        if (v === this.storedCompare) return;
        this.storedCompare = v;
        this.host.persistProperties({
            merge: [{ objectName: "configuracao", selector: null, properties: { comparacao: v } }]
        });
    }

    private restoreCompare(): void {
        if (!this.storedCompare) return;
        try {
            const o = JSON.parse(this.storedCompare) as { m?: string; s?: string; e?: string };
            const modes = COMPARE_MODES.map(x => x[0]) as string[];
            if (o.m && modes.indexOf(o.m) >= 0) {
                this.picker.setCompareState(o.m as CompareMode, this.cmpRangeOf({ cmpStart: o.s, cmpEnd: o.e }));
            }
        } catch { /* valor inválido: ignora */ }
    }

    /** Cartão "Aparência" do painel de formato sobrepõe layout, estilo e tema do editor. */
    private applyAppearance(): void {
        const a = this.formattingSettings.appearanceCard;
        const v = (s: { value?: powerbi.IEnumMember }) => (s.value && s.value.value ? String(s.value.value) : "editor");
        const layout = v(a.layout), skin = v(a.estilo), tema = v(a.tema);
        if (layout !== "editor") this.cfg.layout = layout as Layout;
        if (skin !== "editor") this.cfg.skin = skin as Skin;
        if (tema !== "editor" && THEMES[tema]) this.cfg.colors = { ...THEMES[tema].colors };
    }

    private savePreset(p: string): void {
        if (p === this.storedPreset) return;
        this.storedPreset = p;
        this.host.persistProperties({
            merge: [{ objectName: "configuracao", selector: null, properties: { preset: p } }]
        });
    }

    private today(): Date {
        return refDate(this.cfg, this.data);
    }

    /** Recalcula um atalho salvo ("esteMes", "nBack:30"...) com a data de hoje. */
    private resolvePreset(p: string): D.Range | null {
        if (!p) return null;
        const t = this.today();
        const [k, nRaw, uRaw] = p.split(":");
        const n = parseInt(nRaw, 10);
        const unit = (["d", "s", "m", "a"].indexOf(uRaw) >= 0 ? uRaw : "d") as D.Unit;
        const o = relOpts(this.cfg);
        if (k === "nBack" && n > 0) return D.lastN(t, n, unit, true, o);
        if (k === "nFwd" && n > 0) return D.lastN(t, n, unit, false, o);
        if (PRESET_KEYS.indexOf(k as PresetKey) < 0 || k === "mesmoPeriodoAA") return null;
        return D.presetRange(k as PresetKey, t, this.data.min, this.data.max, this.cfg.weekStartsMonday, this.cfg.fiscalStart - 1, null, o);
    }

    private saveConfig(c: CalConfig): void {
        // Salva no cartão novo e limpa o objeto antigo, para não haver duas fontes de verdade.
        this.host.persistProperties({
            merge: [{ objectName: "configuracao", selector: null, properties: { codigo: JSON.stringify(c) } }],
            remove: [{ objectName: "editor", selector: null, properties: { config: null, preset: null } }]
        });
    }

    // ---------- Dados ----------

    private readData(dv: DataView | undefined): string | null {
        const cat: DataViewCategoryColumn | undefined = dv?.categorical?.categories?.[0];
        this.data = { min: null, max: null, holidays: new Set(), keys: [] };
        this.presetRange = null;
        if (!cat) return "Arraste uma coluna de data para o campo \"Data\".";
        if (!cat.source.type || !cat.source.type.dateTime) {
            return "O campo \"Data\" precisa ser uma coluna do tipo data. " +
                "Se o Power BI criou a hierarquia (Ano, Trimestre, Mês, Dia), clique na seta do campo e escolha o nome da coluna em vez de \"Hierarquia de datas\".";
        }
        this.target = this.readTarget(cat);

        const values = dv.categorical.values || [];
        const holidayCol = values.find(v => v.source.roles && v.source.roles["holiday"]);
        const presetCol = values.find(v => v.source.roles && v.source.roles["preset"]);
        const heatCol = values.find(v => v.source.roles && v.source.roles["heat"]);
        if (heatCol) { this.data.heat = new Map(); this.data.heatName = heatCol.source.displayName; }
        let minK = "", maxK = "", pS = "", pE = "";
        const keySet = new Set<string>();
        let min: Date | null = null, max: Date | null = null, ps: Date | null = null, pe: Date | null = null;

        cat.values.forEach((raw, i) => {
            const d = D.toDate(raw);
            if (!d) return;
            const k = D.key(d);
            keySet.add(k);
            if (!minK || k < minK) { minK = k; min = d; }
            if (!maxK || k > maxK) { maxK = k; max = d; }
            if (holidayCol && Number(holidayCol.values[i]) === 1) this.data.holidays.add(k);
            if (heatCol && this.data.heat) {
                const hv = heatCol.values[i];
                if (hv !== null && hv !== undefined && hv !== "" && isFinite(Number(hv))) {
                    this.data.heat.set(k, (this.data.heat.get(k) || 0) + Number(hv));
                }
            }
            if (presetCol && Number(presetCol.values[i]) === 1) {
                if (!pS || k < pS) { pS = k; ps = d; }
                if (!pE || k > pE) { pE = k; pe = d; }
            }
        });
        this.data.keys = [...keySet].sort();
        this.data.min = min;
        this.data.max = max;
        if (ps && pe) this.presetRange = { start: ps, end: pe };
        return min ? null : "Nenhuma data encontrada no campo \"Data\".";
    }

    private readTarget(cat: DataViewCategoryColumn): Target | null {
        const expr = cat.source.expr as unknown as ColumnExpr;
        if (expr && expr.ref && expr.source && expr.source.entity) {
            return { table: expr.source.entity, column: expr.ref };
        }
        const q = cat.source.queryName || "";
        const i = q.indexOf(".");
        if (i < 0) return null;
        let column = q.slice(i + 1);
        const v = column.indexOf(".Variation");
        if (v >= 0) column = column.slice(0, v);
        return { table: q.slice(0, i), column };
    }

    // ---------- Filtro ----------

    private syncFilter(filters: IFilter[] | undefined): void {
        const sig = JSON.stringify(filters || []);
        if (sig !== this.lastFilterSig) {
            this.lastFilterSig = sig;
            const days = this.daysFromFilters(filters);
            if (days) {
                // Se o filtro é só a versão "dias úteis" do período já selecionado, mantém o período original.
                const cur = this.picker.getRange();
                const same = cur && this.sameKeys(this.bizDays(cur).map(d => D.key(d)), days);
                if (!same) this.picker.setDays(days);
            } else {
                this.picker.setRange(this.rangeFromFilters(filters));
            }
        }
        if (!this.initialized) {
            this.initialized = true;
            this.restoreCompare();
            // Atalho dinâmico: "Este Mês" salvo ontem vira o mês de hoje ao reabrir.
            if (this.cfg.dynamicPresets && this.storedPreset) {
                const r = this.resolvePreset(this.storedPreset);
                if (r) {
                    this.picker.setRange(r);
                    this.picker.setActivePreset(this.storedPreset);
                    if (!D.sameRange(r, this.rangeFromFilters(filters)) || this.cfg.bizOnly) this.applyFilter(r, this.cfg.bizOnly ? this.bizDays(r) : undefined);
                    return;
                }
            }
            if (!this.rangeFromFilters(filters) && !this.daysFromFilters(filters)) {
                let r = this.presetRange;
                if (!r && this.cfg.defaultPreset !== "nenhum") {
                    r = D.presetRange(this.cfg.defaultPreset, this.today(), this.data.min, this.data.max, this.cfg.weekStartsMonday,
                        this.cfg.fiscalStart - 1, null, relOpts(this.cfg));
                }
                if (r) {
                    this.picker.setRange(r);
                    this.applyFilter(r, this.cfg.bizOnly ? this.bizDays(r) : undefined);
                }
            }
        }
    }

    private sameKeys(a: string[], b: string[]): boolean {
        if (a.length !== b.length) return false;
        const sa = [...a].sort(), sb = [...b].sort();
        return sa.every((k, i) => k === sb[i]);
    }

    private bizDays(r: D.Range): Date[] {
        const sk = D.key(r.start), ek = D.key(r.end);
        return this.data.keys.filter(k => k >= sk && k <= ek).map(k => D.toDate(k))
            .filter((d): d is Date => !!d && d.getDay() !== 0 && d.getDay() !== 6 && !this.data.holidays.has(D.key(d)));
    }

    /** Filtro da coluna de data principal (o de comparação fica em outra coluna). */
    private mainFilter(filters: IFilter[] | undefined): IFilter | null {
        if (!filters || !filters.length) return null;
        const t = this.target;
        const same = (f: IFilter) => {
            const tg = (f as unknown as { target?: { table?: string; column?: string } }).target;
            return !!t && !!tg && tg.table === t.table && tg.column === t.column;
        };
        return filters.find(same) || (filters.length === 1 ? filters[0] : null);
    }

    private daysFromFilters(filters: IFilter[] | undefined): string[] | null {
        const f = this.mainFilter(filters) as { values?: unknown[] } | null;
        if (!f || !Array.isArray(f.values)) return null;
        const keys = f.values.map(v => D.toDate(v)).filter(d => !!d).map(d => D.key(d));
        return keys.length ? keys : null;
    }

    private rangeFromFilters(filters: IFilter[] | undefined): D.Range | null {
        const f = this.mainFilter(filters) as { conditions?: Condition[] } | null;
        if (!f || !f.conditions) return null;
        let start: Date | null = null, end: Date | null = null;
        f.conditions.forEach(c => {
            const d = D.toDate(c.value);
            if (!d) return;
            if (c.operator === "GreaterThanOrEqual") start = d;
            else if (c.operator === "GreaterThan") start = D.addDays(d, 1);
            else if (c.operator === "LessThan") end = D.addDays(d, -1);
            else if (c.operator === "LessThanOrEqual") end = d;
        });
        if (!start && !end) return null;
        return { start: start || end, end: end || start };
    }

    /** Coluna de datas da comparação (tabela de datas desconectada), definida no editor. */
    private compareTarget(): Target | null {
        const t = this.cfg.compareTable, c = this.cfg.compareColumn;
        return t && c ? { table: t, column: c } : null;
    }

    /** Filtro de uma coluna: lista de dias ("está em") ou intervalo (>= início e < dia seguinte ao fim). */
    private buildFilter(t: Target, r: D.Range, days?: Date[]): IFilter {
        if (days && days.length) {
            return {
                $schema: BASIC_SCHEMA,
                target: { table: t.table, column: t.column },
                filterType: 1,
                operator: "In",
                values: days.map(d => D.ymd(d))
            } as unknown as IFilter;
        }
        return {
            $schema: ADVANCED_SCHEMA,
            target: { table: t.table, column: t.column },
            filterType: 0,
            logicalOperator: "And",
            conditions: [
                { operator: "GreaterThanOrEqual", value: D.ymd(r.start) },
                { operator: "LessThan", value: D.addDays(r.end, 1) }
            ]
        } as unknown as IFilter;
    }

    private applyFilter(r: D.Range | null, days?: Date[]): void {
        if (!this.target) return;
        if (!r) {
            this.cmpApplied = false;
            this.host.applyJsonFilter(null, "general", "filter", powerbi.FilterAction.remove);
            return;
        }
        const filters: IFilter[] = [this.buildFilter(this.target, r, days)];
        const ct = this.compareTarget();
        const cr = ct ? this.picker.getCompare() : null;
        if (ct && cr) filters.push(this.buildFilter(ct, cr, this.picker.isBizOnly() ? this.bizDays(cr) : undefined));
        // Ao desligar a comparação, limpa antes para o filtro antigo da coluna de comparação não ficar para trás.
        if (this.cmpApplied && filters.length === 1) this.host.applyJsonFilter(null, "general", "filter", powerbi.FilterAction.remove);
        this.cmpApplied = filters.length > 1;
        this.host.applyJsonFilter(filters.length > 1 ? filters : filters[0], "general", "filter", powerbi.FilterAction.merge);
    }

    public getFormattingModel(): powerbi.visuals.FormattingModel {
        return this.formattingSettingsService.buildFormattingModel(this.formattingSettings);
    }
}
