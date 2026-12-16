/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useEffect, useState } from "react";
import { logger } from "matrix-js-sdk/src/logger";
import { Heading, Text } from "@vector-im/compound-web";

import { _t } from "../../../languageHandler";
import { useMatrixClientContext } from "../../../contexts/MatrixClientContext";
import AccessibleButton from "../elements/AccessibleButton";
import {
    getHologramColour,
    HOLOGRAM_COLOURS,
    type HologramColourId,
    setHologramColour,
} from "../../../holonet/hologramColours";
import { HologramSwatch, hologramColourLabel } from "../rooms/RoomListPanel/HolonetHologramColourMenu";

/**
 * Holonet: pick the colour of your hologram in calls, from twelve colours or the theme's colour.
 * Shown under your profile picture in Settings > Account. The same choice is in the status bar during a call.
 */
export function HolonetHologramColour(): JSX.Element {
    const client = useMatrixClientContext();
    const userId = client.getSafeUserId();
    const [current, setCurrent] = useState<HologramColourId | null>(null);
    const [error, setError] = useState(false);

    useEffect(() => {
        let cancelled = false;
        void getHologramColour(client, userId).then((id) => {
            if (!cancelled) setCurrent(id);
        });
        return () => {
            cancelled = true;
        };
    }, [client, userId]);

    const pick = (id: HologramColourId | null): void => {
        const previous = current;
        setCurrent(id);
        setError(false);
        setHologramColour(client, id).catch((e) => {
            logger.warn("Holonet: couldn't save hologram colour", e);
            setCurrent(previous);
            setError(true);
        });
    };

    const choices: Array<HologramColourId | null> = [null, ...HOLOGRAM_COLOURS.map((colour) => colour.id)];
    return (
        <div className="mx_HolonetHologramColour">
            <Heading as="h3" size="sm" weight="semibold" id="mx_HolonetHologramColour_title">
                {_t("holonet_hologram|pick_colour")}
            </Heading>
            <Text size="sm" className="mx_HolonetHologramColour_description">
                {_t("holonet_hologram|settings_description")}
            </Text>
            <div
                className="mx_HolonetHologramColour_swatches"
                role="radiogroup"
                aria-labelledby="mx_HolonetHologramColour_title"
            >
                {choices.map((id) => (
                    <AccessibleButton
                        key={id ?? "theme"}
                        className="mx_HolonetHologramColour_option"
                        role="radio"
                        aria-checked={id === current}
                        title={hologramColourLabel(id)}
                        onClick={() => pick(id)}
                    >
                        <HologramSwatch id={id} className="mx_HolonetHologramColour_swatch" />
                    </AccessibleButton>
                ))}
            </div>
            {error && (
                <Text size="sm" role="alert" className="mx_HolonetHologramColour_error">
                    {_t("holonet_hologram|error_description")}
                </Text>
            )}
        </div>
    );
}
