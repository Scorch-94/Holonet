/*
Copyright 2024 New Vector Ltd.
Copyright 2020 The Matrix.org Foundation C.I.C.

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { hideUpdatePrompt, showUpdatePrompt } from "../holonet/updatePrompt";

/**
 * Holonet: shows a downloaded update as the floating prompt in the bottom-right corner (see
 * holonet/UpdatePrompt.tsx) in place of Element's toast and changelog dialog.
 * @param _version - The running version (unused).
 * @param newVersion - The downloaded version, if the updater reports it.
 * @param _releaseNotes - Release notes (unused).
 */
export const showToast = (_version: string, newVersion: string, _releaseNotes?: string): void => {
    showUpdatePrompt(newVersion);
};

/** Hides the update prompt. */
export const hideToast = (): void => {
    hideUpdatePrompt();
};
