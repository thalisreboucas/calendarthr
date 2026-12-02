"use strict";

import { CalConfig, PRESET_KEYS, PresetKey, presetLabel } from "./config";
import * as D from "./dates";

/** Resultado da interpretação do texto digitado na pesquisa. */
export interface SearchResult {
    /** Período encontrado (null quando é para limpar ou quando não entendeu). */
    range: D.Range | null;
    /** Atalho reconhecido pelo nome (ex.: "mês passado"), para continuar dinâmico ao reabrir. */
    preset?: PresetKey;
    /** Campo vazio: limpar o filtro. */
    clear?: boolean;
    /** Texto não reconhecido. */
    error?: string;
}

const MONTHS = ["janeiro", "fevereiro", "marco", "abril", "maio", "junho",
    "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

export const SEARCH_EXAMPLES = ["2025", "nov 2025", "15/11/2025", "01/11 a 15/11/2025", "1º tri 2025", "últimos 30 dias", "mês passado"];

/** Mês pelo nome ou abreviação (mín. 3 letras): "nov", "novembro", "marco"/"março". */
function monthIndex(w: string): number {
    if (w.length < 3) return -1;
    return MONTHS.findIndex(m => m.indexOf(w) === 0);
}

function fullYear(s: string | undefined, fallback: number): number {
    if (!s) return fallback;
    const n = parseInt(s, 10);
    return s.length <= 2 ? 2000 + n : n;
}

function valid(y: number, m: number, d: number): Date | null {
    const dt = new Date(y, m, d);
    return dt.getFullYear() === y && dt.getMonth() === m && dt.getDate() === d ? dt : null;
}

/** Um pedaço do texto: ano, ano fiscal, semestre, trimestre, mês ou dia. */
function parsePart(p: string, cfg: CalConfig, t: Date): D.Range | null {
    const fsm = Math.max(0, (cfg.fiscalStart || 1) - 1);
    const refFY = D.fiscalYearStart(t, fsm).getFullYear();
    const s = p.trim().replace(/^de\s+/, "").replace(/\s+de\s+/g, " ").replace(/\s+/g, " ");
    let m: RegExpExecArray | null;

    // Ano: 2025
    if ((m = /^(\d{4})$/.exec(s))) {
        const y = +m[1];
        return { start: new Date(y, 0, 1), end: new Date(y, 11, 31) };
    }
    // Ano fiscal: 2025/26, af 2025/26, ano fiscal 2025
    if ((m = /^(?:af|ano fiscal|fy)?\s*(\d{4})\s*\/\s*(\d{2}|\d{4})$/.exec(s)) || (m = /^(?:af|ano fiscal|fy)\s*(\d{4})$/.exec(s))) {
        const y = +m[1];
        return { start: new Date(y, fsm, 1), end: new Date(y + 1, fsm, 0) };
    }
    // Trimestre: 1t 2025, t1 2025, 1º tri 2025, 1 trimestre, q1 2025 (fiscal, se configurado)
    if ((m = /^(?:([1-4])\s*(?:o|º|°)?\s*(?:t|tri|trim|trimestre)|(?:t|q|tri)\s*([1-4]))\s*(\d{2}|\d{4})?$/.exec(s))) {
        const q = +(m[1] || m[2]) - 1;
        const y = m[3] ? fullYear(m[3], refFY) : refFY;
        return { start: new Date(y, fsm + q * 3, 1), end: new Date(y, fsm + q * 3 + 3, 0) };
    }
    // Semestre: 1s 2025, 2º semestre 2025
    if ((m = /^(?:([12])\s*(?:o|º|°)?\s*(?:s|sem|semestre)|s\s*([12]))\s*(\d{2}|\d{4})?$/.exec(s))) {
        const h = +(m[1] || m[2]) - 1;
        const y = m[3] ? fullYear(m[3], refFY) : refFY;
        return { start: new Date(y, fsm + h * 6, 1), end: new Date(y, fsm + h * 6 + 6, 0) };
    }
    // Mês pelo nome: nov, novembro 2025, nov/25, nov.2025
    if ((m = /^([a-z]+)\.?\s*[/\-.]?\s*(\d{2}|\d{4})?$/.exec(s))) {
        const mi = monthIndex(m[1]);
        if (mi < 0) return null;
        const y = fullYear(m[2], t.getFullYear());
        return { start: new Date(y, mi, 1), end: new Date(y, mi + 1, 0) };
    }
    // Mês numérico: 11/2025, 2025-11
    if ((m = /^(\d{1,2})[/\-.](\d{4})$/.exec(s))) {
        const mi = +m[1] - 1;
        if (mi < 0 || mi > 11) return null;
        return { start: new Date(+m[2], mi, 1), end: new Date(+m[2], mi + 1, 0) };
    }
    if ((m = /^(\d{4})-(\d{1,2})$/.exec(s))) {
        const mi = +m[2] - 1;
        if (mi < 0 || mi > 11) return null;
        return { start: new Date(+m[1], mi, 1), end: new Date(+m[1], mi + 1, 0) };
    }
    // Dia ISO: 2025-11-15
    if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s))) {
        const d = valid(+m[1], +m[2] - 1, +m[3]);
        return d ? { start: d, end: d } : null;
    }
    // Dia no formato do visual: 15/11/2025, 15/11/25, 15/11 (ano atual), 15 nov 2025
    const monthFirst = cfg.dateFormat.indexOf("MM") < cfg.dateFormat.indexOf("dd");
    if ((m = /^(\d{1,2})[/.\-](\d{1,2})(?:[/.\-](\d{2}|\d{4}))?$/.exec(s))) {
        const a = +m[1], b = +m[2];
        const [day, mon] = monthFirst ? [b, a] : [a, b];
        const d = valid(fullYear(m[3], t.getFullYear()), mon - 1, day);
        return d ? { start: d, end: d } : null;
    }
    if ((m = /^(\d{1,2})\s*([a-z]+)\.?\s*(\d{2}|\d{4})?$/.exec(s))) {
        const mi = monthIndex(m[2]);
        if (mi < 0) return null;
        const d = valid(fullYear(m[3], t.getFullYear()), mi, +m[1]);
        return d ? { start: d, end: d } : null;
    }
    return null;
}

/**
 * Interpreta o texto da pesquisa. Aceita nomes de atalho ("mês passado"), "últimos/próximos N dias|semanas|meses|anos",
 * um período (ano, ano fiscal, semestre, trimestre, mês, dia) ou um intervalo "A a B" / "A até B" / "A - B" / "entre A e B".
 */
export function parseSearch(text: string, cfg: CalConfig, t: Date, min: Date | null = null, max: Date | null = null): SearchResult {
    const n = D.norm(text || "").trim().replace(/\s+/g, " ");
    if (!n) return { range: null, clear: true };

    // Atalho pelo nome (inclui nomes personalizados no editor)
    const key = PRESET_KEYS.find(k => D.norm(presetLabel(cfg, k)) === n || D.norm(k) === n);
    if (key && key !== "mesmoPeriodoAA") {
        const r = D.presetRange(key, t, min, max, cfg.weekStartsMonday, Math.max(0, (cfg.fiscalStart || 1) - 1), null, {
            includeToday: cfg.includeToday, completeCurrent: cfg.completeCurrent
        });
        return r ? { range: r, preset: key } : { range: null, error: "Esse atalho precisa de dados carregados." };
    }

    // Últimos / próximos N unidades
    let m = /^(ultim[oa]s?|proxim[oa]s?)\s+(\d+)\s*(d|dias?|s|semanas?|m|mes|meses|a|anos?)$/.exec(n);
    if (m) {
        const qty = parseInt(m[2], 10);
        if (qty < 1) return { range: null, error: "Use um número maior que zero." };
        const u = m[3][0] as D.Unit;
        return {
            range: D.lastN(t, qty, u, m[1][0] === "u", {
                includeToday: cfg.includeToday, completeCurrent: cfg.completeCurrent,
                monday: cfg.weekStartsMonday, fsm: Math.max(0, (cfg.fiscalStart || 1) - 1)
            })
        };
    }

    // Intervalo: "A a B", "A ate B", "A - B", "A – B", "entre A e B", "de A a B"
    const body = n.replace(/^entre\s+/, "").replace(/^de\s+/, "");
    const parts = n.indexOf("entre ") === 0
        ? body.split(/\s+e\s+/)
        : body.split(/\s+(?:a|ate)\s+|\s+[-–—~]\s+|\s*[–—~]\s*/);
    if (parts.length === 2) {
        const b = parsePart(parts[1], cfg, t);
        // "01/11 a 15/11/2025", "jan a mar 2025": o início sem ano usa o ano do fim.
        const hasYear = /\b\d{4}\b/.test(parts[0]) || /[/.-]\d{1,2}[/.-]\d{2}$/.test(parts[0].trim()) || /\s\d{2}$/.test(parts[0].trim());
        const tA = b && !hasYear ? new Date(b.start.getFullYear(), t.getMonth(), t.getDate()) : t;
        const a = parsePart(parts[0], cfg, tA);
        if (a && b) {
            const s = D.key(a.start) <= D.key(b.start) ? a.start : b.start;
            const e = D.key(a.end) >= D.key(b.end) ? a.end : b.end;
            return { range: { start: s, end: e } };
        }
        return { range: null, error: `Não entendi "${(a ? parts[1] : parts[0]).trim()}".` };
    }

    const r = parsePart(n, cfg, t);
    return r ? { range: r } : { range: null, error: "Não entendi. Tente: " + SEARCH_EXAMPLES.slice(0, 4).join(", ") };
}

/** Sugestões para a lista do navegador: atalhos, anos e meses dos dados. */
export function searchSuggestions(cfg: CalConfig, keys: string[]): string[] {
    const out: string[] = [];
    [...cfg.presets, ...cfg.pills].forEach(k => {
        const l = presetLabel(cfg, k);
        if (out.indexOf(l) < 0) out.push(l);
    });
    const years = new Set<string>(), months = new Set<string>();
    keys.forEach(k => { years.add(k.slice(0, 4)); months.add(k.slice(0, 7)); });
    [...years].sort().reverse().forEach(y => out.push(y));
    [...months].sort().reverse().slice(0, 24).forEach(ym => {
        out.push(`${D.MONTHS_SHORT[+ym.slice(5, 7) - 1].toLowerCase()} ${ym.slice(0, 4)}`);
    });
    return out;
}
