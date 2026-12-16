/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, type PointerEvent, useRef, useState } from "react";
import { type MatrixClient } from "matrix-js-sdk/src/matrix";
import { logger } from "matrix-js-sdk/src/logger";
import { Text } from "@vector-im/compound-web";

import { _t } from "../../../languageHandler";
import { mediaFromMxc } from "../../../customisations/Media";
import BaseDialog from "./BaseDialog";
import DialogButtons from "../elements/DialogButtons";
import AccessibleButton from "../elements/AccessibleButton";
import Modal from "../../../Modal";
import {
    type AvatarFraming,
    type AvatarShape,
    DEFAULT_FRAMING,
    MAX_ZOOM,
    MIN_ZOOM,
    framingFor,
    framingStyle,
    getAvatarStyle,
    setAvatarFraming,
} from "../../../holonet/avatarStyle";

/** How big the picture is shown while framing it, in pixels. */
const PREVIEW_SIZE = 240;

interface Props {
    /**
     * The Matrix client. Passed in because dialogs open outside the app's React tree, where there's no client context.
     */
    client: MatrixClient;
    /** The picture to frame, as an `mxc://` URI. */
    mxc: string;
    /** The shape it's shown in. */
    shape: AvatarShape;
    /** How it's framed now. */
    framing: AvatarFraming;
    /** Your other pictures still in use, whose framing is kept (see {@link setAvatarFraming}). */
    keep: Array<string | null | undefined>;
    /** Called when the dialog closes; true if the framing was saved. */
    onFinished(saved?: boolean): void;
}

const clamp = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const round = (n: number): number => Math.round(n * 10) / 10;

/**
 * Holonet: frame one of your profile pictures in its shape: drag to move it, use the slider to zoom.
 * Opened from Settings > Account, for your profile picture or any of your rotating pictures.
 */
export function HolonetAvatarFramingDialog({
    client,
    mxc,
    shape,
    framing: initial,
    keep,
    onFinished,
}: Props): JSX.Element {
    const [framing, setFraming] = useState<AvatarFraming>(initial);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState(false);
    const drag = useRef<{ x: number; y: number; start: AvatarFraming } | null>(null);

    const onPointerDown = (e: PointerEvent<HTMLDivElement>): void => {
        e.currentTarget.setPointerCapture?.(e.pointerId);
        drag.current = { x: e.clientX, y: e.clientY, start: framing };
    };
    const onPointerMove = (e: PointerEvent<HTMLDivElement>): void => {
        const start = drag.current;
        if (!start) return;
        // Moving the picture right means showing more of its left side, so the point it's lined up on moves left.
        // The more it's zoomed in, the less the point has to move to shift the picture by the same distance.
        const scale = PREVIEW_SIZE * Math.max(start.start.zoom - 1, 0.5);
        setFraming({
            ...start.start,
            x: round(clamp(start.start.x - ((e.clientX - start.x) / scale) * 100, 0, 100)),
            y: round(clamp(start.start.y - ((e.clientY - start.y) / scale) * 100, 0, 100)),
        });
    };
    const onPointerUp = (): void => {
        drag.current = null;
    };

    const save = async (): Promise<void> => {
        setSaving(true);
        setError(false);
        try {
            await setAvatarFraming(client, mxc, framing, keep);
            onFinished(true);
        } catch (e) {
            logger.warn("Holonet: couldn't save picture framing", e);
            setError(true);
            setSaving(false);
        }
    };

    return (
        <BaseDialog
            className="mx_HolonetAvatarFramingDialog"
            title={_t("holonet_avatar_shape|framing_title")}
            onFinished={() => onFinished(false)}
            contentId="mx_HolonetAvatarFramingDialog_content"
        >
            <div className="mx_HolonetAvatarFramingDialog_content" id="mx_HolonetAvatarFramingDialog_content">
                <Text size="sm" className="mx_HolonetAvatarFramingDialog_hint">
                    {_t("holonet_avatar_shape|framing_hint")}
                </Text>
                <div
                    className="mx_HolonetAvatarFramingDialog_preview"
                    data-holonet-shape={shape}
                    data-holonet-framed
                    style={{ width: PREVIEW_SIZE, height: PREVIEW_SIZE, ...framingStyle(framing) }}
                    onPointerDown={onPointerDown}
                    onPointerMove={onPointerMove}
                    onPointerUp={onPointerUp}
                    onPointerCancel={onPointerUp}
                    data-testid="holonet-framing-preview"
                >
                    <img src={mediaFromMxc(mxc, client).srcHttp ?? undefined} alt="" draggable={false} />
                </div>
                <label className="mx_HolonetAvatarFramingDialog_zoom">
                    <Text as="span" size="sm">
                        {_t("holonet_avatar_shape|zoom")}
                    </Text>
                    <input
                        type="range"
                        min={MIN_ZOOM}
                        max={MAX_ZOOM}
                        step={0.05}
                        value={framing.zoom}
                        onChange={(e) =>
                            setFraming({ ...framing, zoom: clamp(Number(e.target.value), MIN_ZOOM, MAX_ZOOM) })
                        }
                    />
                </label>
                <AccessibleButton kind="link_inline" onClick={() => setFraming(DEFAULT_FRAMING)}>
                    {_t("holonet_avatar_shape|reset")}
                </AccessibleButton>
                {error && (
                    <Text size="sm" role="alert" className="mx_HolonetAvatarFramingDialog_error">
                        {_t("holonet_avatar_shape|error")}
                    </Text>
                )}
            </div>
            <DialogButtons
                primaryButton={_t("action|save")}
                onPrimaryButtonClick={() => void save()}
                primaryDisabled={saving}
                onCancel={() => onFinished(false)}
            />
        </BaseDialog>
    );
}

/**
 * Open {@link HolonetAvatarFramingDialog} for one of your pictures, in your current shape and framing.
 * @param client - The Matrix client.
 * @param mxc - The picture, as an `mxc://` URI.
 * @param keep - Your other pictures still in use, whose framing is kept.
 */
export async function openAvatarFramingDialog(
    client: MatrixClient,
    mxc: string,
    keep: Array<string | null | undefined>,
): Promise<void> {
    const style = await getAvatarStyle(client, client.getSafeUserId());
    Modal.createDialog(HolonetAvatarFramingDialog, {
        client,
        mxc,
        shape: style.shape,
        framing: framingFor(style, mxc),
        keep,
    });
}
