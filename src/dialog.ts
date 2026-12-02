"use strict";

import powerbi from "powerbi-visuals-api";
import "./../style/visual.less";

import DialogConstructorOptions = powerbi.extensibility.visual.DialogConstructorOptions;
import IDialogHost = powerbi.extensibility.visual.IDialogHost;

import { CalConfig, CompareMode, mergeConfig } from "./config";
import * as D from "./dates";
import { Picker, PickerState } from "./picker";

declare global {
    var dialogRegistry: Record<string, unknown>;
}

/** Estado enviado do visual para a janela. Datas trafegam como texto yyyy-mm-dd. */
export interface DialogState {
    cfg: CalConfig;
    keys: string[];
    holidays: string[];
    start: string | null;
    end: string | null;
    days: string[] | null;
    preset: string | null;
    heat?: [string, number][];
    heatName?: string;
    cmp?: CompareMode;
    cmpStart?: string | null;
    cmpEnd?: string | null;
}

/** Resultado devolvido pela janela ao visual. */
export interface DialogResult {
    start: string | null;
    end: string | null;
    days: string[] | null;
    preset: string | null;
    /** "Só dias úteis" ligado na janela. */
    biz?: boolean;
    cmp?: CompareMode;
    cmpStart?: string | null;
    cmpEnd?: string | null;
}

/**
 * Janela do Power BI (Dialog API) que abre fora da área do visual.
 * Roda num iframe próprio: recebe tudo pelo initialState e devolve a seleção com setResult.
 */
export class CalendarDialog {
    static id = "thrCalendarDialog";
    private host: IDialogHost;

    constructor(options: DialogConstructorOptions, initialState: object) {
        this.host = options.host;
        const st = initialState as DialogState;
        const cfg = mergeConfig(st.cfg);
        cfg.applyMode = "instantaneo";   // o botão OK da janela confirma
        cfg.listDropdown = false;
        cfg.showHeader = false;           // a janela já tem barra de título

        const keys = st.keys || [];
        options.element.style.margin = "0";
        const el = options.element;
        el.style.height = `${window.innerHeight}px`;
        el.style.width = "100%";
        options.element.style.overflow = "hidden";

        const picker = new Picker(options.element, cfg, (r, days, preset) => {
            const st: PickerState = picker.getState();
            const res: DialogResult = {
                start: r ? D.key(r.start) : null,
                end: r ? D.key(r.end) : null,
                days: days && days.length ? days.map(d => D.key(d)) : null,
                preset: preset || null,
                biz: picker.isBizOnly(),
                cmp: st.cmp, cmpStart: st.cmpStart, cmpEnd: st.cmpEnd
            };
            this.host.setResult(res);
        });
        picker.setData({
            min: keys.length ? D.toDate(keys[0]) : null,
            max: keys.length ? D.toDate(keys[keys.length - 1]) : null,
            holidays: new Set(st.holidays || []),
            keys,
            heat: st.heat && st.heat.length ? new Map(st.heat) : undefined,
            heatName: st.heatName
        });
        const cs = st.cmpStart ? D.toDate(st.cmpStart) : null;
        picker.setCompareState(st.cmp, cs ? { start: cs, end: (st.cmpEnd ? D.toDate(st.cmpEnd) : null) || cs } : null);
        if (st.days && st.days.length) picker.setDays(st.days);
        else if (st.start) {
            const s = D.toDate(st.start), e = D.toDate(st.end || st.start) || s;
            if (s) picker.setRange({ start: s, end: e });
        }
        if (st.preset) picker.setActivePreset(st.preset);

        // Resultado inicial = seleção atual (OK sem mexer mantém o filtro).
        this.host.setResult({ start: st.start, end: st.end, days: st.days, preset: st.preset, biz: !!st.cfg.bizOnly,
            cmp: st.cmp, cmpStart: st.cmpStart || null, cmpEnd: st.cmpEnd || null } as DialogResult);

        picker.render();
        let raf = 0;
        const refit = () => {
            cancelAnimationFrame(raf);
            raf = requestAnimationFrame(() => {
                el.style.height = `${window.innerHeight}px`;
                picker.render();
            });
        };
        window.addEventListener("resize", refit);
        if (typeof ResizeObserver !== "undefined") new ResizeObserver(refit).observe(document.documentElement);
    }
}

globalThis.dialogRegistry = globalThis.dialogRegistry || {};
globalThis.dialogRegistry[CalendarDialog.id] = CalendarDialog;
