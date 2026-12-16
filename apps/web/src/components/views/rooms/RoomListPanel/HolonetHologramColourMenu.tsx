/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX } from "react";

import { _t } from "../../../../languageHandler";
import IconizedContextMenu, {
    IconizedContextMenuOptionList,
    IconizedContextMenuRadio,
} from "../../context_menus/IconizedContextMenu";
import { alwaysAboveRightOf, ChevronFace } from "../../../structures/ContextMenu";
import {
    CLEAR_HOLOGRAM_COLOUR,
    HOLOGRAM_COLOURS,
    hologramColour,
    type HologramColourId,
} from "../../../../holonet/hologramColours";

/**
 * The name of a hologram colour, or of the theme's colour for null.
 * @param id - The colour.
 */
export function hologramColourLabel(id: HologramColourId | null): string {
    switch (id) {
        case null:
            return _t("holonet_hologram|colour_theme");
        case "cyan":
            return _t("holonet_hologram|colour_cyan");
        case "blue":
            return _t("holonet_hologram|colour_blue");
        case "indigo":
            return _t("holonet_hologram|colour_indigo");
        case "purple":
            return _t("holonet_hologram|colour_purple");
        case "pink":
            return _t("holonet_hologram|colour_pink");
        case "red":
            return _t("holonet_hologram|colour_red");
        case "orange":
            return _t("holonet_hologram|colour_orange");
        case "gold":
            return _t("holonet_hologram|colour_gold");
        case "lime":
            return _t("holonet_hologram|colour_lime");
        case "green":
            return _t("holonet_hologram|colour_green");
        case "teal":
            return _t("holonet_hologram|colour_teal");
        case "clear":
            return _t("holonet_hologram|colour_clear");
    }
}

/**
 * A round swatch of a hologram colour: filled for a colour, glass for clear, and a ring of the theme colours for the
 * theme's colour.
 */
export function HologramSwatch({ id, className }: { id: HologramColourId | null; className: string }): JSX.Element {
    const hex = hologramColour(id)?.hex;
    return (
        <span
            className={className}
            data-theme-colour={id ? undefined : true}
            data-clear={id === CLEAR_HOLOGRAM_COLOUR ? true : undefined}
            style={hex ? { backgroundColor: hex } : undefined}
        />
    );
}

interface Props {
    /** The colour you have now; null for the theme's colour. */
    current: HologramColourId | null;
    /** The element the menu opens above. */
    anchor: HTMLElement;
    /** Called with the colour you pick. */
    onPick: (id: HologramColourId | null) => void;
    /** Called when the menu closes. */
    onFinished: () => void;
}

/**
 * Holonet: the menu that opens from the hologram button in the status bar while you're in a call, to pick the
 * colour of your hologram: one of twelve, or the theme's colour.
 */
export function HolonetHologramColourMenu({ current, anchor, onPick, onFinished }: Props): JSX.Element {
    const choices: Array<HologramColourId | null> = [null, ...HOLOGRAM_COLOURS.map((colour) => colour.id)];
    return (
        <IconizedContextMenu
            {...alwaysAboveRightOf(anchor.getBoundingClientRect(), ChevronFace.None, 8)}
            onFinished={onFinished}
            className="mx_HolonetHologramColourMenu"
            compact
        >
            <IconizedContextMenuOptionList first label={_t("holonet_hologram|pick_colour")}>
                {choices.map((id) => (
                    <IconizedContextMenuRadio
                        key={id ?? "theme"}
                        label={hologramColourLabel(id)}
                        icon={<HologramSwatch id={id} className="mx_HolonetHologramColourMenu_swatch" />}
                        active={id === current}
                        onClick={() => {
                            onFinished();
                            onPick(id);
                        }}
                    />
                ))}
            </IconizedContextMenuOptionList>
        </IconizedContextMenu>
    );
}
