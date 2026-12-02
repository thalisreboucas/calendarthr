"use strict";

export type PresetKey =
    "hoje" | "ontem" | "dataMinima" | "dataMaxima" |
    "estaSemana" | "semanaPassada" | "esteMes" | "mesPassado" |
    "trimestreAtual" | "esteAno" | "anoPassado" |
    "ultimos7" | "ultimos30" | "ultimos90" | "anoAteHoje" | "tudo" |
    "amanha" | "proximaSemana" | "proximoMes" | "proximos7" | "proximos30" |
    "mesAteHoje" | "trimestrePassado" | "semestreAtual" | "ultimos12m" |
    "ultimos3mf" | "ultimos6mf" | "ultimos12mf" | "anoFechado" | "mesmoPeriodoAA";

export const PRESET_KEYS: PresetKey[] = [
    "hoje", "ontem", "dataMinima", "dataMaxima",
    "estaSemana", "semanaPassada", "esteMes", "mesPassado",
    "trimestreAtual", "esteAno", "anoPassado",
    "ultimos7", "ultimos30", "ultimos90", "anoAteHoje", "tudo",
    "amanha", "proximaSemana", "proximoMes", "proximos7", "proximos30",
    "mesAteHoje", "trimestrePassado", "semestreAtual", "ultimos12m",
    "ultimos3mf", "ultimos6mf", "ultimos12mf", "anoFechado", "mesmoPeriodoAA"
];

export const PRESET_LABELS: Record<PresetKey, string> = {
    hoje: "Hoje",
    ontem: "Ontem",
    dataMinima: "Data Mínima",
    dataMaxima: "Data Máxima",
    estaSemana: "Esta Semana",
    semanaPassada: "Semana Passada",
    esteMes: "Este Mês",
    mesPassado: "Mês Passado",
    trimestreAtual: "Trimestre Atual",
    esteAno: "Ano Atual",
    anoPassado: "Ano Passado",
    ultimos7: "Últimos 7 dias",
    ultimos30: "Últimos 30 dias",
    ultimos90: "Últimos 90 dias",
    anoAteHoje: "Ano até hoje",
    tudo: "Todo o período",
    amanha: "Amanhã",
    proximaSemana: "Próxima Semana",
    proximoMes: "Próximo Mês",
    proximos7: "Próximos 7 dias",
    proximos30: "Próximos 30 dias",
    mesAteHoje: "Mês até hoje",
    trimestrePassado: "Trimestre Passado",
    semestreAtual: "Semestre Atual",
    ultimos12m: "Últimos 12 meses",
    ultimos3mf: "Últimos 3 meses fechados",
    ultimos6mf: "Últimos 6 meses fechados",
    ultimos12mf: "Últimos 12 meses fechados",
    anoFechado: "Último ano fechado",
    mesmoPeriodoAA: "Mesmo período do ano anterior"
};

export type CompareMode = "nenhum" | "anterior" | "anoAnterior" | "personalizado";
export const COMPARE_MODES: [CompareMode, string][] = [
    ["nenhum", "Sem comparação"],
    ["anterior", "Período anterior"],
    ["anoAnterior", "Mesmo período do ano anterior"],
    ["personalizado", "Personalizado"]
];
export type TodayMode = "sistema" | "maxData" | "minData" | "fixa";

export type Layout = "completo" | "calendario" | "compacto" | "botoes" | "anoMes" | "lista" | "timeline" | "menu" | "pesquisa";
export type Grain = "ano" | "trimestre" | "mes" | "semana" | "dia";

export interface Colors {
    primary: string;
    primarySoft: string;
    onPrimary: string;
    background: string;
    surface: string;
    text: string;
    muted: string;
    border: string;
    holiday: string;
    /** Contorno do período de comparação. */
    compare: string;
    /** Cor do mapa de calor (diferente do destaque, para não confundir com a seleção). */
    heat: string;
}

export type Skin = "moderno" | "minimal" | "brutalista" | "vidro" | "suave";
export const SKINS: [Skin, string][] = [
    ["moderno", "Moderno (cartão com cabeçalho)"],
    ["minimal", "Minimal (linhas retas)"],
    ["brutalista", "Brutalista (bordas grossas)"],
    ["vidro", "Vidro (translúcido)"],
    ["suave", "Suave (relevo)"]
];

export interface CalConfig {
    layout: Layout;
    skin: Skin;
    bizOnly: boolean;
    showBizToggle: boolean;
    dynamicPresets: boolean;
    title: string;
    showHeader: boolean;
    listDepth: "mes" | "dia";
    listOrder: "desc" | "asc";
    listSelectAll: boolean;
    listSearch: boolean;
    listCounts: boolean;
    listDropdown: boolean;
    popupMode: boolean;
    popupLayout: Layout;
    popupWidth: number;
    popupHeight: number;
    months: number;
    rangeMode: boolean;
    applyMode: "instantaneo" | "botao";
    weekStartsMonday: boolean;
    todayMode: TodayMode;
    /** Data de referência fixa (yyyy-mm-dd), usada quando todayMode = "fixa". */
    anchorDate: string;
    /** "iso": semanas ISO 8601 (começam na segunda; S1 = semana da 1ª quinta-feira). */
    weekStandard: "simples" | "iso";
    /** "Últimos N" contam o dia de hoje. */
    includeToday: boolean;
    /** "Últimos N meses/semanas/anos" incluem o período atual inteiro (como no Tableau). */
    completeCurrent: boolean;
    /** Ctrl + clique adiciona outro período no calendário. */
    multiRange: boolean;
    compareMode: CompareMode;
    showCompare: boolean;
    compareTable: string;
    compareColumn: string;
    heatmap: boolean;
    /** Layout Menu: mostra atalhos e trimestres dentro do menu. */
    menuPresets: boolean;
    menuQuarters: boolean;
    /** Layout Pesquisa: sugestões do navegador e exemplos clicáveis. */
    searchSuggest: boolean;
    searchExamples: boolean;
    defaultPreset: PresetKey | "nenhum";
    dateFormat: string;
    showActions: boolean;
    showTodayButton: boolean;
    showInputs: boolean;
    showRangeToggle: boolean;
    showNDays: boolean;
    showPills: boolean;
    pillsPosition: "topo" | "base";
    pillShape: "pill" | "rounded" | "square";
    btnStyle: "segmentado" | "contorno" | "suave" | "semFundo";
    pillsAlign: "esquerda" | "centro" | "direita";
    yearsCount: number;
    ymStyle: "auto" | "faixa" | "grade";
    compactNative: boolean;
    listNative: boolean;
    nativeZoom: number;
    fiscalStart: number;
    tlGrain: Grain;
    tlGrains: boolean;
    monthLabel: "completo" | "tres" | "uma";
    showHint: boolean;
    selFill: boolean;
    selBold: boolean;
    selUnderline: boolean;
    selBorder: boolean;
    transparentBg: boolean;
    autoScale: boolean;
    maxScale: number;
    disableOutOfRange: boolean;
    dimWeekends: boolean;
    showHolidays: boolean;
    presets: PresetKey[];
    pills: PresetKey[];
    labels: Partial<Record<PresetKey, string>>;
    colors: Colors;
    fontFamily: string;
    fontSize: number;
    radius: number;
}

export const THEMES: Record<string, { name: string; colors: Colors }> = {
    thrClaro: {
        name: "thr Branco",
        colors: {
            primary: "#000000", primarySoft: "#EBEBEB", onPrimary: "#FFFFFF",
            background: "#FFFFFF", surface: "#F5F5F5", text: "#000000",
            muted: "#9A9A9A", border: "#E2E2E2", holiday: "#000000", compare: "#6B6B6B", heat: "#7A7A7A"
        }
    },
    thrEscuro: {
        name: "thr Preto",
        colors: {
            primary: "#FFFFFF", primarySoft: "#2A2A2A", onPrimary: "#000000",
            background: "#000000", surface: "#0F0F0F", text: "#FFFFFF",
            muted: "#6E6E6E", border: "#2B2B2B", holiday: "#FFFFFF", compare: "#B5B5B5", heat: "#9A9A9A"
        }
    },
    grafite: {
        name: "Grafite",
        colors: {
            primary: "#FFFFFF", primarySoft: "#333333", onPrimary: "#111111",
            background: "#1F1F1F", surface: "#262626", text: "#EDEDED",
            muted: "#8A8A8A", border: "#333333", holiday: "#FFFFFF", compare: "#A8A8A8", heat: "#9A9A9A"
        }
    },
    pwrClaro: {
        name: "PWR Claro",
        colors: {
            primary: "#FF5B00", primarySoft: "#FFE8DB", onPrimary: "#FFFFFF",
            background: "#FFFFFF", surface: "#F6F7FA", text: "#05244F",
            muted: "#8A93A8", border: "#DDE1EA", holiday: "#3C58B4", compare: "#3C58B4", heat: "#3C58B4"
        }
    },
    pwrEscuro: {
        name: "PWR Escuro",
        colors: {
            primary: "#FF5B00", primarySoft: "#4A2814", onPrimary: "#FFFFFF",
            background: "#1C1F26", surface: "#252932", text: "#F2F4F8",
            muted: "#7D8597", border: "#383D49", holiday: "#7F96E8", compare: "#7F96E8", heat: "#7F96E8"
        }
    },
    azul: {
        name: "Azul Corporativo",
        colors: {
            primary: "#3C58B4", primarySoft: "#E3E8F7", onPrimary: "#FFFFFF",
            background: "#FFFFFF", surface: "#F4F6FB", text: "#05244F",
            muted: "#8A93A8", border: "#DDE1EA", holiday: "#FF5B00", compare: "#FF5B00", heat: "#FF5B00"
        }
    },
    marinho: {
        name: "Marinho",
        colors: {
            primary: "#FF5B00", primarySoft: "#123766", onPrimary: "#FFFFFF",
            background: "#05244F", surface: "#0B2E5E", text: "#FFFFFF",
            muted: "#8EA2C4", border: "#1D4377", holiday: "#FFB38A", compare: "#7FB2FF", heat: "#8EC5FF"
        }
    }
};

export function defaultConfig(): CalConfig {
    return {
        layout: "completo",
        skin: "moderno",
        bizOnly: false,
        showBizToggle: true,
        dynamicPresets: true,
        title: "Período",
        showHeader: true,
        listDepth: "dia",
        listOrder: "desc",
        listSelectAll: true,
        listSearch: true,
        listCounts: true,
        listDropdown: false,
        popupMode: false,
        popupLayout: "lista",
        popupWidth: 360,
        popupHeight: 440,
        months: 1,
        rangeMode: true,
        applyMode: "botao",
        weekStartsMonday: false,
        todayMode: "sistema",
        anchorDate: "",
        weekStandard: "simples",
        includeToday: true,
        completeCurrent: false,
        multiRange: true,
        compareMode: "nenhum",
        showCompare: false,
        compareTable: "",
        compareColumn: "",
        heatmap: true,
        menuPresets: true,
        menuQuarters: false,
        searchSuggest: true,
        searchExamples: true,
        defaultPreset: "nenhum",
        dateFormat: "dd/MM/yyyy",
        showActions: true,
        showTodayButton: true,
        showInputs: true,
        showRangeToggle: true,
        showNDays: true,
        showPills: false,
        pillsPosition: "topo",
        pillShape: "rounded",
        btnStyle: "segmentado",
        pillsAlign: "esquerda",
        yearsCount: 3,
        ymStyle: "auto",
        compactNative: true,
        listNative: true,
        nativeZoom: 130,
        fiscalStart: 1,
        tlGrain: "mes",
        tlGrains: true,
        monthLabel: "tres",
        showHint: false,
        selFill: true,
        selBold: true,
        selUnderline: false,
        selBorder: false,
        transparentBg: false,
        autoScale: true,
        maxScale: 1.8,
        disableOutOfRange: true,
        dimWeekends: true,
        showHolidays: true,
        presets: ["ontem", "hoje", "dataMinima", "estaSemana", "semanaPassada", "esteMes"],
        pills: ["anoPassado", "esteAno", "mesPassado", "esteMes"],
        labels: {},
        colors: { ...THEMES.thrClaro.colors },
        fontFamily: "Montserrat",
        fontSize: 13,
        radius: 6
    };
}

/** Cores aceitas: #hex, rgb()/rgba(), hsl()/hsla() ou nome (ex.: "transparent"). */
const COLOR_RE = /^(#[0-9a-f]{3,8}|(rgb|hsl)a?\([\d\s.,%/-]+\)|[a-z]{3,30})$/i;

function pick<T>(v: unknown, allowed: readonly T[], fallback: T): T {
    return allowed.indexOf(v as T) >= 0 ? (v as T) : fallback;
}

function bool(v: unknown, fallback: boolean): boolean {
    return typeof v === "boolean" ? v : fallback;
}

function num(v: unknown, fallback: number, min: number, max: number): number {
    const n = Number(v);
    return isFinite(n) && v !== null && v !== "" ? Math.min(max, Math.max(min, n)) : fallback;
}

function keys(v: unknown, fallback: PresetKey[]): PresetKey[] {
    if (!Array.isArray(v)) return fallback;
    return v.filter((k, i) => PRESET_KEYS.indexOf(k) >= 0 && v.indexOf(k) === i) as PresetKey[];
}

/** Junta o JSON salvo com os valores padrão, ignorando chaves inválidas. */
export function mergeConfig(raw: unknown): CalConfig {
    const d = defaultConfig();
    if (!raw || typeof raw !== "object") return d;
    const r = raw as Record<string, unknown>;
    const colorsRaw = (r.colors && typeof r.colors === "object") ? r.colors as Record<string, unknown> : {};
    const colors = { ...d.colors };
    (Object.keys(colors) as (keyof Colors)[]).forEach(k => {
        const v = colorsRaw[k];
        if (typeof v === "string" && COLOR_RE.test(v.trim())) colors[k] = v.trim();
    });
    const labelsRaw = (r.labels && typeof r.labels === "object") ? r.labels as Record<string, unknown> : {};
    const labels: Partial<Record<PresetKey, string>> = {};
    PRESET_KEYS.forEach(k => {
        if (typeof labelsRaw[k] === "string" && (labelsRaw[k] as string).trim()) labels[k] = labelsRaw[k] as string;
    });

    return {
        layout: pick(r.layout, ["completo", "calendario", "compacto", "botoes", "anoMes", "lista", "timeline", "menu", "pesquisa"] as Layout[], d.layout),
        skin: pick(r.skin, SKINS.map(x => x[0]), d.skin),
        bizOnly: bool(r.bizOnly, d.bizOnly),
        showBizToggle: bool(r.showBizToggle, d.showBizToggle),
        dynamicPresets: bool(r.dynamicPresets, d.dynamicPresets),
        title: typeof r.title === "string" ? r.title : d.title,
        showHeader: bool(r.showHeader, d.showHeader),
        listDepth: pick(r.listDepth, ["mes", "dia"] as const, d.listDepth),
        listOrder: pick(r.listOrder, ["desc", "asc"] as const, d.listOrder),
        listSelectAll: bool(r.listSelectAll, d.listSelectAll),
        listSearch: bool(r.listSearch, d.listSearch),
        listCounts: bool(r.listCounts, d.listCounts),
        listDropdown: bool(r.listDropdown, d.listDropdown),
        popupMode: bool(r.popupMode, d.popupMode),
        popupLayout: pick(r.popupLayout, ["completo", "calendario", "botoes", "anoMes", "lista", "timeline"] as Layout[], d.popupLayout),
        popupWidth: Math.round(num(r.popupWidth, d.popupWidth, 240, 1600)),
        popupHeight: Math.round(num(r.popupHeight, d.popupHeight, 210, 1200)),
        months: Math.round(num(r.months, d.months, 1, 2)),
        rangeMode: bool(r.rangeMode, d.rangeMode),
        applyMode: pick(r.applyMode, ["instantaneo", "botao"] as const, d.applyMode),
        weekStartsMonday: bool(r.weekStartsMonday, d.weekStartsMonday),
        todayMode: pick(r.todayMode, ["sistema", "maxData", "minData", "fixa"] as TodayMode[], d.todayMode),
        anchorDate: typeof r.anchorDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(r.anchorDate) ? r.anchorDate : "",
        weekStandard: pick(r.weekStandard, ["simples", "iso"] as const, d.weekStandard),
        includeToday: bool(r.includeToday, d.includeToday),
        completeCurrent: bool(r.completeCurrent, d.completeCurrent),
        multiRange: bool(r.multiRange, d.multiRange),
        compareMode: pick(r.compareMode, COMPARE_MODES.map(x => x[0]), d.compareMode),
        showCompare: bool(r.showCompare, d.showCompare),
        compareTable: typeof r.compareTable === "string" ? r.compareTable.trim() : "",
        compareColumn: typeof r.compareColumn === "string" ? r.compareColumn.trim() : "",
        heatmap: bool(r.heatmap, d.heatmap),
        menuPresets: bool(r.menuPresets, d.menuPresets),
        menuQuarters: bool(r.menuQuarters, d.menuQuarters),
        searchSuggest: bool(r.searchSuggest, d.searchSuggest),
        searchExamples: bool(r.searchExamples, d.searchExamples),
        defaultPreset: pick(r.defaultPreset, ["nenhum", ...PRESET_KEYS] as (PresetKey | "nenhum")[], d.defaultPreset),
        dateFormat: pick(r.dateFormat, ["dd/MM/yyyy", "MM/dd/yyyy", "yyyy-MM-dd", "dd.MM.yyyy"], d.dateFormat),
        showActions: bool(r.showActions, d.showActions),
        showTodayButton: bool(r.showTodayButton, d.showTodayButton),
        showInputs: bool(r.showInputs, d.showInputs),
        showRangeToggle: bool(r.showRangeToggle, d.showRangeToggle),
        showNDays: bool(r.showNDays, d.showNDays),
        showPills: bool(r.showPills, d.showPills),
        pillsPosition: pick(r.pillsPosition, ["topo", "base"] as const, d.pillsPosition),
        pillShape: pick(r.pillShape, ["pill", "rounded", "square"] as const, d.pillShape),
        btnStyle: pick(r.btnStyle, ["segmentado", "contorno", "suave", "semFundo"] as const, d.btnStyle),
        pillsAlign: pick(r.pillsAlign, ["esquerda", "centro", "direita"] as const, d.pillsAlign),
        yearsCount: Math.round(num(r.yearsCount, d.yearsCount, 1, 9)),
        ymStyle: pick(r.ymStyle, ["auto", "faixa", "grade"] as const, d.ymStyle),
        compactNative: bool(r.compactNative, d.compactNative),
        listNative: bool(r.listNative, d.listNative),
        nativeZoom: Math.round(num(r.nativeZoom, d.nativeZoom, 100, 180)),
        fiscalStart: Math.round(num(r.fiscalStart, d.fiscalStart, 1, 12)),
        tlGrain: pick(r.tlGrain, ["ano", "trimestre", "mes", "semana", "dia"] as Grain[], d.tlGrain),
        tlGrains: bool(r.tlGrains, d.tlGrains),
        monthLabel: pick(r.monthLabel, ["completo", "tres", "uma"] as const, d.monthLabel),
        showHint: bool(r.showHint, d.showHint),
        selFill: bool(r.selFill, d.selFill),
        selBold: bool(r.selBold, d.selBold),
        selUnderline: bool(r.selUnderline, d.selUnderline),
        selBorder: bool(r.selBorder, d.selBorder),
        transparentBg: bool(r.transparentBg, d.transparentBg),
        autoScale: bool(r.autoScale, d.autoScale),
        maxScale: num(r.maxScale, d.maxScale, 1, 3),
        disableOutOfRange: bool(r.disableOutOfRange, d.disableOutOfRange),
        dimWeekends: bool(r.dimWeekends, d.dimWeekends),
        showHolidays: bool(r.showHolidays, d.showHolidays),
        presets: keys(r.presets, d.presets),
        pills: keys(r.pills, d.pills),
        labels,
        colors,
        fontFamily: typeof r.fontFamily === "string" && r.fontFamily ? r.fontFamily : d.fontFamily,
        fontSize: num(r.fontSize, d.fontSize, 8, 28),
        radius: num(r.radius, d.radius, 0, 24)
    };
}

export function presetLabel(cfg: CalConfig, k: PresetKey): string {
    return cfg.labels[k] || PRESET_LABELS[k];
}
