/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { logger } from "matrix-js-sdk/src/logger";

import Modal from "../Modal";
import PlatformPeg from "../PlatformPeg";
import { takeWhatsNewToShow } from "./whatsNew";
import { WhatsNewDialog } from "./WhatsNewDialog";

/**
 * `holonet/CHANGELOG.md` with the entry files from `holonet/changelog.d/` folded into "Unreleased", baked in by
 * webpack's DefinePlugin at build time (see readChangelog.ts). Not defined in unit tests.
 */
declare const __HOLONET_CHANGELOG__: string | undefined;

/**
 * Holonet: after an update, opens the "What's new" window with this version's notes from the Holonet changelog
 * bundled into the app. Does nothing if they were already shown on this device.
 */
export async function showWhatsNewIfUpdated(changelogText?: string): Promise<void> {
    try {
        changelogText ??= typeof __HOLONET_CHANGELOG__ === "string" ? __HOLONET_CHANGELOG__ : "";
        const version = await PlatformPeg.get()?.getAppVersion();
        if (!version) return;
        const whatsNew = takeWhatsNewToShow(changelogText, version);
        if (!whatsNew) return;
        Modal.createDialog(WhatsNewDialog, { whatsNew });
    } catch (e) {
        logger.warn("Holonet: couldn't show what's new", e);
    }
}
