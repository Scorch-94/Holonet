/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useSyncExternalStore } from "react";
import { Button } from "@vector-im/compound-web";

import { _t } from "../languageHandler";
import SdkConfig from "../SdkConfig";
import PlatformPeg from "../PlatformPeg";
import { getPendingUpdate, hideUpdatePrompt, subscribeToUpdatePrompt } from "./updatePrompt";

/**
 * Holonet: a floating box in the bottom-right corner of the app when an update has downloaded,
 * offering to restart now or later.
 */
export function UpdatePrompt(): JSX.Element | null {
    const update = useSyncExternalStore(subscribeToUpdatePrompt, getPendingUpdate);
    if (!update) return null;

    const brand = SdkConfig.get().brand;
    const onRestart = (): void => {
        PlatformPeg.get()?.installUpdate();
    };
    const onLater = (): void => {
        PlatformPeg.get()?.deferUpdate(update.newVersion);
        hideUpdatePrompt();
    };

    return (
        <section className="hn_UpdatePrompt" role="status" aria-label={_t("holonet_update|title")}>
            <h2 className="hn_UpdatePrompt_title">{_t("holonet_update|title")}</h2>
            <p className="hn_UpdatePrompt_description">
                {update.newVersion
                    ? _t("holonet_update|description_version", { brand, version: update.newVersion })
                    : _t("holonet_update|description", { brand })}
            </p>
            <div className="hn_UpdatePrompt_buttons">
                <Button kind="primary" size="md" onClick={onRestart}>
                    {_t("holonet_update|restart")}
                </Button>
                <Button kind="secondary" size="md" onClick={onLater}>
                    {_t("holonet_update|later")}
                </Button>
            </div>
        </section>
    );
}
