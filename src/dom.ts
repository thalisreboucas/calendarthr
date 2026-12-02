"use strict";

export function h<K extends keyof HTMLElementTagNameMap>(
    tag: K, cls?: string, text?: string, parent?: HTMLElement
): HTMLElementTagNameMap[K] {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
}

/**
 * Limpa o elemento de uma vez. Se um campo lá dentro estiver em foco, tira o foco antes:
 * o "blur" dispara o "change" do campo, que pode redesenhar a tela no meio da limpeza.
 */
export function clear(el: HTMLElement): void {
    const active = document.activeElement as HTMLElement | null;
    if (active && active !== el && el.contains(active)) active.blur();
    el.replaceChildren();
}

const PATHS: Record<string, string[]> = {
    cal: ["M8 2v4", "M16 2v4", "M3 10h18", "M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"],
    left: ["M15 18l-6-6 6-6"],
    right: ["M9 18l6-6-6-6"],
    down: ["M6 9l6 6 6-6"],
    close: ["M18 6L6 18", "M6 6l12 12"],
    up: ["M18 15l-6-6-6 6"],
    search: ["M17 11a6 6 0 1 1-12 0a6 6 0 0 1 12 0z", "M21 21l-4.3-4.3"],
    eraser: ["M7 21l-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21", "M22 21H7", "M5 11l9 9"],
    collapse: ["M4 14h6v6", "M20 10h-6V4", "M14 10l7-7", "M3 21l7-7"],
    expand: ["M15 3h6v6", "M9 21H3v-6", "M21 3l-7 7", "M3 21l7-7"],
    plus: ["M12 5v14", "M5 12h14"],
    minus: ["M5 12h14"],
    check: ["M20 6L9 17l-5-5"],
    today: ["M18 12a6 6 0 1 1-12 0a6 6 0 0 1 12 0z", "M12 2v4", "M12 18v4", "M2 12h4", "M18 12h4"]
};

export function icon(name: keyof typeof PATHS | string): SVGSVGElement {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "2");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    (PATHS[name] || []).forEach(d => {
        const p = document.createElementNS(ns, "path");
        p.setAttribute("d", d);
        svg.appendChild(p);
    });
    return svg;
}

export function iconButton(name: string, cls: string, onClick: () => void, title?: string): HTMLButtonElement {
    const b = h("button", cls);
    b.appendChild(icon(name));
    if (title) b.title = title;
    b.onclick = (e) => { e.stopPropagation(); onClick(); };
    return b;
}
