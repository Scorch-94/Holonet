/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type ChangeEvent, type JSX, useRef, useState } from "react";
import { logger } from "matrix-js-sdk/src/logger";
import { Heading, Text } from "@vector-im/compound-web";

import { _t } from "../../../languageHandler";
import { useMatrixClientContext } from "../../../contexts/MatrixClientContext";
import { useAccountData } from "../../../hooks/useAccountData";
import AccessibleButton from "../elements/AccessibleButton";
import StyledRadioButton from "../elements/StyledRadioButton";
import {
    BUNDLED_NOTIFICATION_SOUNDS,
    type BundledNotificationSoundId,
    bundledNotificationSoundUrl,
    CLASSIC_NOTIFICATION_SOUND,
    CUSTOM_NOTIFICATION_SOUND,
    customNotificationSoundUrl,
    getNotificationSoundChoice,
    MAX_CUSTOM_NOTIFICATION_SOUND_BYTES,
    NOTIFICATION_SOUND_EVENT_TYPE,
    setCustomNotificationSound,
    setNotificationSound,
} from "../../../holonet/notificationSounds";

type SoundId = BundledNotificationSoundId | typeof CLASSIC_NOTIFICATION_SOUND | typeof CUSTOM_NOTIFICATION_SOUND;

/** Element's own message sound, as served with the app. */
const CLASSIC_SOUND_URL = "media/message.mp3";

/** The name a bundled sound is listed under. */
function bundledSoundLabel(id: BundledNotificationSoundId): string {
    switch (id) {
        case "chime":
            return _t("holonet_notification_sound|sound_chime");
        case "ping":
            return _t("holonet_notification_sound|sound_ping");
        case "droplet":
            return _t("holonet_notification_sound|sound_droplet");
        case "comlink":
            return _t("holonet_notification_sound|sound_comlink");
        case "pluck":
            return _t("holonet_notification_sound|sound_pluck");
    }
}

/** Plays a sound once, for trying it out. */
function preview(url: string): void {
    const audio = new Audio(url);
    audio.play().catch((e) => logger.warn("Holonet: couldn't play notification sound", e));
}

/**
 * Holonet: pick the sound new messages make, in Settings > Notifications. Element's own sound, one of Holonet's
 * bundled sounds, or a sound file of your own. Each one can be tried out before or after picking it.
 */
export function HolonetNotificationSound(): JSX.Element {
    const client = useMatrixClientContext();
    // Re-renders when the choice changes, here or on another device.
    useAccountData(client, NOTIFICATION_SOUND_EVENT_TYPE);
    const saved = getNotificationSoundChoice(client);
    const [pending, setPending] = useState<SoundId | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<"save" | "too_big" | null>(null);
    const fileInput = useRef<HTMLInputElement>(null);

    const current = (pending ?? saved.sound) as SoundId;

    const save = (id: SoundId, work: () => Promise<void>): void => {
        setPending(id);
        setBusy(true);
        setError(null);
        work()
            .catch((e) => {
                logger.warn("Holonet: couldn't save notification sound", e);
                setError("save");
            })
            .finally(() => {
                setPending(null);
                setBusy(false);
            });
    };

    /** Saves a sound and plays it, so you hear what you picked. */
    const pick = (id: SoundId, url: string | null): void => {
        save(id, () => setNotificationSound(client, id));
        if (url) preview(url);
    };

    const onFileChosen = (ev: ChangeEvent<HTMLInputElement>): void => {
        const file = ev.target.files?.[0];
        ev.target.value = "";
        if (!file) return;
        if (file.size > MAX_CUSTOM_NOTIFICATION_SOUND_BYTES) {
            setError("too_big");
            return;
        }
        save(CUSTOM_NOTIFICATION_SOUND, () => setCustomNotificationSound(client, file));
    };

    const row = (id: SoundId, label: string, url: string | null): JSX.Element => (
        <div className="mx_HolonetNotificationSound_row" key={id}>
            <StyledRadioButton
                name="holonetNotificationSound"
                value={id}
                checked={current === id}
                disabled={busy}
                onChange={() => pick(id, url)}
            >
                {label}
            </StyledRadioButton>
            {url && (
                <AccessibleButton
                    kind="link_inline"
                    className="mx_HolonetNotificationSound_play"
                    aria-label={_t("holonet_notification_sound|play", { name: label })}
                    onClick={() => preview(url)}
                >
                    {_t("holonet_notification_sound|play_short")}
                </AccessibleButton>
            )}
        </div>
    );

    const customUrl = saved.url ? customNotificationSoundUrl(client, saved.url) : null;
    const customLabel = saved.name
        ? _t("holonet_notification_sound|custom_named", { name: saved.name })
        : _t("holonet_notification_sound|custom");

    return (
        <div className="mx_HolonetNotificationSound">
            <Heading as="h3" size="sm" weight="semibold" id="mx_HolonetNotificationSound_title">
                {_t("holonet_notification_sound|title")}
            </Heading>
            <Text size="sm" className="mx_HolonetNotificationSound_description">
                {_t("holonet_notification_sound|description")}
            </Text>
            <div role="radiogroup" aria-labelledby="mx_HolonetNotificationSound_title">
                {row(CLASSIC_NOTIFICATION_SOUND, _t("holonet_notification_sound|sound_classic"), CLASSIC_SOUND_URL)}
                {BUNDLED_NOTIFICATION_SOUNDS.map((id) =>
                    row(id, bundledSoundLabel(id), bundledNotificationSoundUrl(id)),
                )}
                {saved.url && row(CUSTOM_NOTIFICATION_SOUND, customLabel, customUrl)}
            </div>
            <AccessibleButton
                kind="secondary"
                className="mx_HolonetNotificationSound_upload"
                disabled={busy}
                onClick={() => fileInput.current?.click()}
            >
                {_t("holonet_notification_sound|choose_file")}
            </AccessibleButton>
            <input
                ref={fileInput}
                type="file"
                accept="audio/*"
                hidden
                data-testid="holonet-notification-sound-file"
                onChange={onFileChosen}
            />
            {error && (
                <Text size="sm" role="alert" className="mx_HolonetNotificationSound_error">
                    {error === "too_big"
                        ? _t("holonet_notification_sound|error_too_big")
                        : _t("holonet_notification_sound|error")}
                </Text>
            )}
        </div>
    );
}
