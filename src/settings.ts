"use strict";

import powerbi from "powerbi-visuals-api";
import { formattingSettings } from "powerbi-visuals-utils-formattingmodel";

import FormattingSettingsCard = formattingSettings.SimpleCard;
import FormattingSettingsCompositeCard = formattingSettings.CompositeCard;
import FormattingSettingsGroup = formattingSettings.Group;
import FormattingSettingsSlice = formattingSettings.Slice;
import FormattingSettingsModel = formattingSettings.Model;

// ---------- Listas das opções ----------

const SAME = { value: "editor", displayName: "Igual ao editor" };

export const LAYOUT_ITEMS = [
    SAME,
    { value: "completo", displayName: "Completo (atalhos + calendário)" },
    { value: "calendario", displayName: "Só calendário" },
    { value: "compacto", displayName: "Compacto (caixas de data)" },
    { value: "botoes", displayName: "Só botões" },
    { value: "anoMes", displayName: "Ano e mês" },
    { value: "lista", displayName: "Lista (ano › mês › dia)" },
    { value: "timeline", displayName: "Linha do tempo" },
    { value: "menu", displayName: "Menu suspenso (nativo)" },
    { value: "pesquisa", displayName: "Pesquisa (digitar data ou ano)" }
];

export const SKIN_ITEMS = [
    SAME,
    { value: "moderno", displayName: "Moderno" },
    { value: "minimal", displayName: "Minimal" },
    { value: "brutalista", displayName: "Brutalista" },
    { value: "vidro", displayName: "Vidro" },
    { value: "suave", displayName: "Suave" }
];

export const THEME_ITEMS = [
    SAME,
    { value: "thrClaro", displayName: "thr Branco" },
    { value: "thrEscuro", displayName: "thr Preto" },
    { value: "grafite", displayName: "Grafite" },
    { value: "pwrClaro", displayName: "PWR Claro" },
    { value: "pwrEscuro", displayName: "PWR Escuro" },
    { value: "azul", displayName: "Azul Corporativo" },
    { value: "marinho", displayName: "Marinho" }
];

export const POPUP_CONTENT = [
    { value: "completo", displayName: "Completo (atalhos + calendário)" },
    { value: "calendario", displayName: "Só calendário" },
    { value: "lista", displayName: "Lista (ano › mês › dia)" },
    { value: "anoMes", displayName: "Ano e mês" },
    { value: "timeline", displayName: "Linha do tempo" },
    { value: "botoes", displayName: "Só botões" }
];

export const POPUP_MONTHS = [
    { value: "editor", displayName: "Igual ao editor" },
    { value: "1", displayName: "1 mês" },
    { value: "2", displayName: "2 meses lado a lado" }
];

export const POPUP_POSITION = [
    { value: "foco", displayName: "Tela cheia, sem moldura" },
    { value: "centro", displayName: "Janela no centro da tela" },
    { value: "abaixo", displayName: "Janela logo abaixo do botão" }
];

const px = (min: number, max: number): powerbi.visuals.NumUpDownFormat => ({
    unitSymbol: "px",
    minValue: { type: powerbi.visuals.ValidatorType.Min, value: min },
    maxValue: { type: powerbi.visuals.ValidatorType.Max, value: max }
});

// ---------- Aparência: atalho para o essencial, sem abrir o editor ----------

class AppearanceCardSettings extends FormattingSettingsCard {
    layout = new formattingSettings.ItemDropdown({
        name: "layout",
        displayName: "Layout",
        description: "Sobrepõe o layout escolhido no editor.",
        items: LAYOUT_ITEMS,
        value: SAME
    });

    estilo = new formattingSettings.ItemDropdown({
        name: "estilo",
        displayName: "Estilo",
        items: SKIN_ITEMS,
        value: SAME
    });

    tema = new formattingSettings.ItemDropdown({
        name: "tema",
        displayName: "Tema de cores",
        items: THEME_ITEMS,
        value: SAME
    });

    name: string = "aparencia";
    displayName: string = "Aparência";
    description: string = "Para personalizar tudo (atalhos, cores, textos), use o menu ... do visual › Editar.";
    slices: Array<FormattingSettingsSlice> = [this.layout, this.estilo, this.tema];
}

// ---------- Modo suspenso: chave no título e opções em grupos ----------

class PopupContentGroup extends FormattingSettingsGroup {
    conteudo = new formattingSettings.ItemDropdown({
        name: "conteudo",
        displayName: "O que abre",
        items: POPUP_CONTENT,
        value: POPUP_CONTENT[0]
    });

    meses = new formattingSettings.ItemDropdown({
        name: "meses",
        displayName: "Meses lado a lado",
        description: "Com 2 meses a janela se alarga sozinha para caber os dois.",
        items: POPUP_MONTHS,
        value: POPUP_MONTHS[2]
    });

    name: string = "grpConteudo";
    displayName: string = "Conteúdo";
    slices: Array<FormattingSettingsSlice> = [this.conteudo, this.meses];
}

class PopupWindowGroup extends FormattingSettingsGroup {
    posicao = new formattingSettings.ItemDropdown({
        name: "posicao",
        displayName: "Onde abrir",
        description: "Tela cheia não mostra a moldura do Power BI (sem OK/Cancelar).",
        items: POPUP_POSITION,
        value: POPUP_POSITION[0]
    });

    largura = new formattingSettings.NumUpDown({
        name: "largura",
        displayName: "Largura",
        value: 640,
        options: px(240, 1600)
    });

    altura = new formattingSettings.NumUpDown({
        name: "altura",
        displayName: "Altura",
        value: 460,
        options: px(210, 1200)
    });

    name: string = "grpJanela";
    displayName: string = "Janela";
    slices: Array<FormattingSettingsSlice> = [this.posicao, this.largura, this.altura];
}

class PopupButtonGroup extends FormattingSettingsGroup {
    rotulo = new formattingSettings.TextInput({
        name: "rotulo",
        displayName: "Texto quando vazio",
        placeholder: "Selecionar período",
        value: ""
    });

    name: string = "grpBotao";
    displayName: string = "Botão";
    slices: Array<FormattingSettingsSlice> = [this.rotulo];
}

class PopupCardSettings extends FormattingSettingsCompositeCard {
    ativo = new formattingSettings.ToggleSwitch({
        name: "ativo",
        displayName: "Ativar modo suspenso",
        value: false
    });

    grpConteudo = new PopupContentGroup(Object());
    grpJanela = new PopupWindowGroup(Object());
    grpBotao = new PopupButtonGroup(Object());

    // Atalhos usados pelo visual (mesmos nomes de antes)
    get conteudo() { return this.grpConteudo.conteudo; }
    get meses() { return this.grpConteudo.meses; }
    get posicao() { return this.grpJanela.posicao; }
    get largura() { return this.grpJanela.largura; }
    get altura() { return this.grpJanela.altura; }
    get rotulo() { return this.grpBotao.rotulo; }

    name: string = "suspenso";
    displayName: string = "Modo suspenso";
    description: string = "O visual vira um botão e o calendário abre por cima do relatório.";
    topLevelSlice = this.ativo;
    groups: Array<FormattingSettingsGroup> = [this.grpConteudo, this.grpJanela, this.grpBotao];

    /** Desligado: mostra só a chave. Ligado: só as opções que valem para o conteúdo escolhido. */
    onPreProcess(): void {
        const on = !!this.ativo.value;
        this.groups.forEach(g => { g.visible = on; });
        const c = this.conteudo.value ? this.conteudo.value.value : "completo";
        this.meses.visible = c === "completo" || c === "calendario";
    }
}

// ---------- Fundo ----------

class BackgroundCardSettings extends FormattingSettingsCard {
    transparente = new formattingSettings.ToggleSwitch({
        name: "transparente",
        displayName: "Fundo transparente",
        value: false
    });

    name: string = "fundo";
    displayName: string = "Fundo transparente";
    description: string = "Remove o fundo do cartão, do botão e das listas. Desligue também Geral › Efeitos › Plano de fundo.";
    topLevelSlice = this.transparente;
    slices: Array<FormattingSettingsSlice> = [];
}

// ---------- Configuração do editor ----------

class ConfigCardSettings extends FormattingSettingsCard {
    dica = new formattingSettings.ReadOnlyText({
        name: "dica",
        displayName: "Como editar",
        value: "Menu ... do visual › Editar. Para copiar o estilo para outro calendário, cole este código nele."
    });

    codigo = new formattingSettings.TextArea({
        name: "codigo",
        displayName: "Código da configuração",
        placeholder: "Configuração padrão (apague o código para voltar ao padrão)",
        value: ""
    });

    preset = new formattingSettings.TextInput({
        name: "preset",
        displayName: "Atalho ativo",
        placeholder: "",
        value: "",
        visible: false
    });

    comparacao = new formattingSettings.TextInput({
        name: "comparacao",
        displayName: "Comparação ativa",
        placeholder: "",
        value: "",
        visible: false
    });

    name: string = "configuracao";
    displayName: string = "Configuração do editor";
    slices: Array<FormattingSettingsSlice> = [this.dica, this.codigo, this.preset, this.comparacao];
}

export class VisualFormattingSettingsModel extends FormattingSettingsModel {
    appearanceCard = new AppearanceCardSettings();
    popupCard = new PopupCardSettings();
    bgCard = new BackgroundCardSettings();
    configCard = new ConfigCardSettings();
    cards = [this.appearanceCard, this.popupCard, this.bgCard, this.configCard];
}
