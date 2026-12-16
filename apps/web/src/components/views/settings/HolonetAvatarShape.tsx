/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useState } from "react";
import { logger } from "matrix-js-sdk/src/logger";
import { Heading, Text } from "@vector-im/compound-web";

import { _t } from "../../../languageHandler";
import { useMatrixClientContext } from "../../../contexts/MatrixClientContext";
import AccessibleButton from "../elements/AccessibleButton";
import { mediaFromMxc } from "../../../customisations/Media";
import { useAccountData } from "../../../hooks/useAccountData";
import {
    AVATAR_SHAPES,
    type AvatarShape,
    framingFor,
    framingStyle,
    isFramed,
    setAvatarShape,
    useAvatarStyle,
} from "../../../holonet/avatarStyle";
import { AVATAR_ROTATION_EVENT_TYPE, type AvatarRotationContent, readRotation } from "../../../holonet/avatarRotation";
import { openAvatarFramingDialog } from "../dialogs/HolonetAvatarFramingDialog";

interface Props {
    /** Your profile picture as an `mxc://` URI, shown in each shape. Without one the shapes are plain. */
    avatarMxc?: string | null;
}

/** The name of a shape, for its button. */
function shapeLabel(shape: AvatarShape): string {
    switch (shape) {
        case "circle":
            return _t("holonet_avatar_shape|circle");
        case "square":
            return _t("holonet_avatar_shape|square");
        case "diamond":
            return _t("holonet_avatar_shape|diamond");
        case "hexagon":
            return _t("holonet_avatar_shape|hexagon");
    }
}

/**
 * Holonet: pick the shape of your profile picture (circle, square, diamond or hexagon) and frame the picture in it.
 * Both are saved in your profile, so everyone sees your picture that way. Shown under your profile picture in
 * Settings > Account.
 */
export function HolonetAvatarShape({ avatarMxc }: Props): JSX.Element {
    const client = useMatrixClientContext();
    const style = useAvatarStyle(client, client.getSafeUserId());
    const rotation = readRotation(useAccountData<AvatarRotationContent>(client, AVATAR_ROTATION_EVENT_TYPE));
    const saved = style.shape;
    const framing = framingFor(style, avatarMxc);
    const avatarUrl = avatarMxc ? mediaFromMxc(avatarMxc, client).getSquareThumbnailHttp(96) : null;
    // While saving, show the new choice; if saving fails, go back to what's saved.
    const [picked, setPicked] = useState<AvatarShape | null>(null);
    const [error, setError] = useState(false);
    const current = picked ?? saved;

    const pick = (shape: AvatarShape): void => {
        setPicked(shape);
        setError(false);
        setAvatarShape(client, shape)
            .catch((e) => {
                logger.warn("Holonet: couldn't save avatar shape", e);
                setError(true);
            })
            .finally(() => setPicked(null));
    };

    return (
        <div className="mx_HolonetAvatarShape">
            <Heading as="h3" size="sm" weight="semibold" id="mx_HolonetAvatarShape_title">
                {_t("holonet_avatar_shape|title")}
            </Heading>
            <Text size="sm" className="mx_HolonetAvatarShape_description">
                {_t("holonet_avatar_shape|description")}
            </Text>
            <div
                className="mx_HolonetAvatarShape_options"
                role="radiogroup"
                aria-labelledby="mx_HolonetAvatarShape_title"
            >
                {AVATAR_SHAPES.map((shape) => (
                    <AccessibleButton
                        key={shape}
                        className="mx_HolonetAvatarShape_option"
                        role="radio"
                        aria-checked={shape === current}
                        onClick={() => pick(shape)}
                    >
                        <span
                            className="mx_HolonetAvatarShape_preview"
                            data-holonet-shape={shape}
                            data-holonet-framed={(avatarUrl && isFramed(framing)) || undefined}
                            style={framingStyle(framing)}
                            aria-hidden="true"
                        >
                            {avatarUrl && <img src={avatarUrl} alt="" />}
                        </span>
                        <Text as="span" size="sm">
                            {shapeLabel(shape)}
                        </Text>
                    </AccessibleButton>
                ))}
            </div>
            {avatarMxc && (
                <AccessibleButton
                    kind="link_inline"
                    className="mx_HolonetAvatarShape_frame"
                    onClick={() => void openAvatarFramingDialog(client, avatarMxc, rotation.pictures)}
                >
                    {_t("holonet_avatar_shape|adjust_framing")}
                </AccessibleButton>
            )}
            {error && (
                <Text size="sm" role="alert" className="mx_HolonetAvatarShape_error">
                    {_t("holonet_avatar_shape|error")}
                </Text>
            )}
        </div>
    );
}
