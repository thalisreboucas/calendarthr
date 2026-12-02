"use strict";

import { PresetKey } from "./config";

export interface Range { start: Date; end: Date; }

export const MONTHS_SHORT = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
export const MONTHS_LONG = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
    "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
export const WEEKDAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

const pad = (n: number, l = 2) => n.toString().padStart(l, "0");

export function ymd(d: Date): Date {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

export function today(): Date {
    return ymd(new Date());
}

export function key(d: Date): string {
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function addDays(d: Date, n: number): Date {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
}

export function toDate(v: unknown): Date | null {
    if (v === null || v === undefined || typeof v === "boolean") return null;
    // "2015-12-10" seria lido como meia-noite UTC (= dia 9 às 21h no Brasil). Monta no fuso local.
    if (typeof v === "string") {
        const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
        if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
    }
    const d = v instanceof Date ? v : new Date(v as string | number);
    return isNaN(d.getTime()) ? null : ymd(d);
}

export function startOfWeek(d: Date, monday: boolean): Date {
    const dow = d.getDay();
    return addDays(d, -(monday ? (dow + 6) % 7 : dow));
}

export function format(d: Date | null, fmt: string): string {
    if (!d) return "";
    return fmt.replace("dd", pad(d.getDate()))
        .replace("MM", pad(d.getMonth() + 1))
        .replace("yyyy", String(d.getFullYear()));
}

export function parse(s: string, fmt: string): Date | null {
    const parts = (s || "").match(/\d+/g);
    const tokens = fmt.match(/dd|MM|yyyy/g);
    if (!parts || !tokens || parts.length !== 3) return null;
    let y = 0, m = 0, dd = 0;
    tokens.forEach((t, i) => {
        const n = parseInt(parts[i], 10);
        if (t === "dd") dd = n; else if (t === "MM") m = n; else y = n < 100 ? 2000 + n : n;
    });
    const d = new Date(y, m - 1, dd);
    return d.getFullYear() === y && d.getMonth() === m - 1 && d.getDate() === dd ? d : null;
}

/** Soma meses mantendo o dia (limitado ao último dia do mês de destino). */
export function addMonths(d: Date, n: number): Date {
    const last = new Date(d.getFullYear(), d.getMonth() + n + 1, 0).getDate();
    return new Date(d.getFullYear(), d.getMonth() + n, Math.min(d.getDate(), last));
}

/** Início do ano fiscal que contém t. fsm = mês de início (0 = janeiro). */
export function fiscalYearStart(t: Date, fsm: number): Date {
    const y = t.getMonth() >= fsm ? t.getFullYear() : t.getFullYear() - 1;
    return new Date(y, fsm, 1);
}

export type Unit = "d" | "s" | "m" | "a";
export const UNIT_LABELS: Record<Unit, string> = { d: "dias", s: "semanas", m: "meses", a: "anos" };

/** Opções dos períodos relativos ("Últimos N", "Próximos N"). */
export interface RelOpts {
    /** false: o período termina ontem (ou começa amanhã, nos "próximos"). */
    includeToday?: boolean;
    /** true: "Últimos N meses/semanas/anos" incluem o mês/semana/ano atual inteiro. */
    completeCurrent?: boolean;
    monday?: boolean;
    /** Mês de início do ano fiscal (0 = janeiro). */
    fsm?: number;
}

/** "Últimos N" (back) ou "próximos N" (fwd). Por padrão conta hoje. */
export function lastN(t0: Date, n: number, unit: Unit, back: boolean, o: RelOpts = {}): Range {
    if (back && o.completeCurrent && unit !== "d") {
        const y = t0.getFullYear(), m = t0.getMonth();
        if (unit === "m") return { start: new Date(y, m - (n - 1), 1), end: new Date(y, m + 1, 0) };
        if (unit === "s") {
            const s = startOfWeek(t0, !!o.monday);
            return { start: addDays(s, -7 * (n - 1)), end: addDays(s, 6) };
        }
        const fy = fiscalYearStart(t0, o.fsm || 0);
        return { start: new Date(fy.getFullYear() - (n - 1), fy.getMonth(), 1), end: new Date(fy.getFullYear() + 1, fy.getMonth(), 0) };
    }
    const t = o.includeToday === false ? addDays(t0, back ? -1 : 1) : t0;
    const sign = back ? -1 : 1;
    let other: Date;
    if (unit === "d") other = addDays(t, sign * (n - 1));
    else if (unit === "s") other = addDays(t, sign * (n * 7 - 1));
    else {
        const shifted = addMonths(t, sign * n * (unit === "a" ? 12 : 1));
        // Para frente a partir do fim do mês (31/01 + 1 mês) o dia não existe no destino e foi limitado
        // ao último dia (28/02): esse já é o fim do período, sem tirar mais um dia.
        const clamped = shifted.getDate() !== t.getDate();
        other = !back && clamped ? shifted : addDays(shifted, -sign);
    }
    return back ? { start: other, end: t } : { start: t, end: other };
}

/**
 * fsm: mês de início do ano fiscal (0 = janeiro) — vale para ano, trimestre, semestre e "até hoje".
 * cur: seleção atual, usada por "Mesmo período do ano anterior".
 */
export function presetRange(k: PresetKey, t: Date, min: Date | null, max: Date | null, monday: boolean,
    fsm = 0, cur: Range | null = null, o: RelOpts = {}): Range | null {
    const rel: RelOpts = { ...o, monday, fsm };
    const y = t.getFullYear(), m = t.getMonth();
    const r = (start: Date, end: Date): Range => ({ start, end });
    const fy = fiscalYearStart(t, fsm);
    const fyY = fy.getFullYear();
    // posição do mês dentro do ano fiscal (0..11)
    const fm = (m - fsm + 12) % 12;
    const fMonth = (i: number) => new Date(fyY, fsm + i, 1);
    switch (k) {
        case "hoje": return r(t, t);
        case "ontem": return r(addDays(t, -1), addDays(t, -1));
        case "dataMinima": return min ? r(min, min) : null;
        case "dataMaxima": return max ? r(max, max) : null;
        case "estaSemana": { const s = startOfWeek(t, monday); return r(s, addDays(s, 6)); }
        case "semanaPassada": { const s = addDays(startOfWeek(t, monday), -7); return r(s, addDays(s, 6)); }
        case "esteMes": return r(new Date(y, m, 1), new Date(y, m + 1, 0));
        case "mesPassado": return r(new Date(y, m - 1, 1), new Date(y, m, 0));
        case "trimestreAtual": { const q = Math.floor(fm / 3) * 3; return r(fMonth(q), addDays(fMonth(q + 3), -1)); }
        case "trimestrePassado": { const q = Math.floor(fm / 3) * 3 - 3; return r(fMonth(q), addDays(fMonth(q + 3), -1)); }
        case "semestreAtual": { const sm = fm < 6 ? 0 : 6; return r(fMonth(sm), addDays(fMonth(sm + 6), -1)); }
        case "esteAno": return r(fy, addDays(fMonth(12), -1));
        case "anoPassado":
        case "anoFechado": return r(fMonth(-12), addDays(fy, -1));
        case "anoAteHoje": return r(fy, t);
        case "ultimos7": return lastN(t, 7, "d", true, rel);
        case "ultimos30": return lastN(t, 30, "d", true, rel);
        case "ultimos90": return lastN(t, 90, "d", true, rel);
        case "tudo": return min && max ? r(min, max) : null;
        case "amanha": return r(addDays(t, 1), addDays(t, 1));
        case "proximaSemana": { const s = addDays(startOfWeek(t, monday), 7); return r(s, addDays(s, 6)); }
        case "proximoMes": return r(new Date(y, m + 1, 1), new Date(y, m + 2, 0));
        case "proximos7": return lastN(t, 7, "d", false, rel);
        case "proximos30": return lastN(t, 30, "d", false, rel);
        case "mesAteHoje": return r(new Date(y, m, 1), t);
        // 12 meses contando o mês atual até hoje (não inclui dias futuros).
        case "ultimos12m": return o.completeCurrent ? r(new Date(y, m - 11, 1), new Date(y, m + 1, 0))
            : r(new Date(y, m - 11, 1), o.includeToday === false ? addDays(t, -1) : t);
        // Períodos fechados: terminam no último dia do mês passado (não misturam o mês corrente).
        case "ultimos3mf": return r(new Date(y, m - 3, 1), new Date(y, m, 0));
        case "ultimos6mf": return r(new Date(y, m - 6, 1), new Date(y, m, 0));
        case "ultimos12mf": return r(new Date(y, m - 12, 1), new Date(y, m, 0));
        case "mesmoPeriodoAA": return sameLastYear(cur || r(new Date(y, m, 1), new Date(y, m + 1, 0)));
    }
    return null;
}

/** Mesmo período 12 meses antes. Se termina no fim do mês, mantém o fim do mês (29/02 → 28/02 e vice-versa). */
export function sameLastYear(base: Range): Range {
    const endIsMonthEnd = addDays(base.end, 1).getDate() === 1;
    const end = endIsMonthEnd ? new Date(base.end.getFullYear() - 1, base.end.getMonth() + 1, 0) : addMonths(base.end, -12);
    return { start: addMonths(base.start, -12), end };
}

/** Quantidade de dias do período, contando as duas pontas. Imune ao horário de verão. */
export function daysIn(r: Range): number {
    return Math.round((Date.UTC(r.end.getFullYear(), r.end.getMonth(), r.end.getDate()) -
        Date.UTC(r.start.getFullYear(), r.start.getMonth(), r.start.getDate())) / 86400000) + 1;
}

/**
 * Período anterior com o mesmo tamanho. Se a seleção é de meses inteiros (ex.: out–dez),
 * volta o mesmo número de meses (jul–set); senão, o mesmo número de dias.
 */
export function previousPeriod(r: Range): Range {
    const wholeMonths = r.start.getDate() === 1 && addDays(r.end, 1).getDate() === 1;
    if (wholeMonths) {
        const n = (r.end.getFullYear() - r.start.getFullYear()) * 12 + r.end.getMonth() - r.start.getMonth() + 1;
        return { start: new Date(r.start.getFullYear(), r.start.getMonth() - n, 1), end: new Date(r.start.getFullYear(), r.start.getMonth(), 0) };
    }
    const n = daysIn(r);
    return { start: addDays(r.start, -n), end: addDays(r.start, -1) };
}

export function sameRange(a: Range | null, b: Range | null): boolean {
    if (!a || !b) return a === b;
    return key(a.start) === key(b.start) && key(a.end) === key(b.end);
}

/**
 * Número da semana. Simples: S1 = semana que contém 1º de janeiro.
 * ISO 8601: semanas de segunda a domingo; S1 = semana que contém a primeira quinta-feira do ano.
 * Conta em dias, imune ao horário de verão.
 */
export function weekNumber(d: Date, monday: boolean, iso = false): number {
    if (iso) {
        const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
        t.setUTCDate(t.getUTCDate() + 3 - ((t.getUTCDay() + 6) % 7));   // quinta-feira da mesma semana
        const jan4 = new Date(Date.UTC(t.getUTCFullYear(), 0, 4));
        return 1 + Math.round(((t.getTime() - jan4.getTime()) / 86400000 - 3 + ((jan4.getUTCDay() + 6) % 7)) / 7);
    }
    const s = startOfWeek(new Date(d.getFullYear(), 0, 1), monday);
    const days = Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) -
        Date.UTC(s.getFullYear(), s.getMonth(), s.getDate())) / 86400000);
    return Math.floor(days / 7) + 1;
}

/** Rótulo do ano fiscal que começa no ano y (ex.: "2025/26"). Com ano civil, só o ano. */
export function fiscalLabel(y: number, fsm: number): string {
    return fsm ? `${y}/${String((y + 1) % 100).padStart(2, "0")}` : String(y);
}

/** Texto sem acento e em minúsculas, para buscas ("marco" encontra "Março"). */
export function norm(s: string): string {
    return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}
