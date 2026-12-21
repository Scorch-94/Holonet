/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type ChangeEvent, type JSX, useEffect, useState } from "react";
import { logger } from "matrix-js-sdk/src/logger";
import { ErrorMessage, Root, SettingsToggleInput } from "@vector-im/compound-web";

import { _t } from "../../../languageHandler";
import { useMatrixClientContext } from "../../../contexts/MatrixClientContext";
import { useAccountData } from "../../../hooks/useAccountData";
import {
    IDLE_AFTER_MS,
    isPhonePushPauseEnabled,
    PHONE_PUSH_PAUSE_EVENT_TYPE,
    PUSHER_TOGGLE_FEATURE,
    setPhonePushPauseEnabled,
} from "../../../holonet/phonePushPause";

/**
 * Holonet: Settings > Notifications switch for "no phone notifications while I'm using the desktop app". Says so
 * when the homeserver can't do it yet.
 */
export function HolonetPhonePushPause(): JSX.Element {
    const client = useMatrixClientContext();
    // Re-renders when it's switched here or on another device.
    useAccountData(client, PHONE_PUSH_PAUSE_EVENT_TYPE);
    const enabled = isPhonePushPauseEnabled(client);
    const [supported, setSupported] = useState<boolean | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(false);

    useEffect(() => {
        let live = true;
        client
            .doesServerSupportUnstableFeature(PUSHER_TOGGLE_FEATURE)
            .then((s) => live && setSupported(s))
            .catch(() => live && setSupported(false));
        return () => {
            live = false;
        };
    }, [client]);

    const onChange = (e: ChangeEvent<HTMLInputElement>): void => {
        setBusy(true);
        setError(false);
        setPhonePushPauseEnabled(client, e.target.checked)
            .catch((err) => {
                logger.warn("Holonet: couldn't save phone notification setting", err);
                setError(true);
            })
            .finally(() => setBusy(false));
    };

    const help =
        supported === false
            ? _t("holonet_phone_push_pause|unsupported")
            : _t("holonet_phone_push_pause|description", { minutes: IDLE_AFTER_MS / 60_000 });

    return (
        <Root className="mx_HolonetPhonePushPause" onSubmit={(e) => e.preventDefault()}>
            <SettingsToggleInput
                name="holonet_phone_push_pause"
                label={_t("holonet_phone_push_pause|label")}
                helpMessage={help}
                checked={enabled}
                disabled={busy || supported === false}
                onChange={onChange}
            />
            {error && <ErrorMessage>{_t("holonet_phone_push_pause|error")}</ErrorMessage>}
        </Root>
    );
}
