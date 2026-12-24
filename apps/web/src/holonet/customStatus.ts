/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { type UserStatus } from "@element-hq/web-shared-components";
import { type MatrixClient } from "matrix-js-sdk/src/matrix";

/** The public profile field (MSC4426) a custom status is saved in. Element clients read the same one. */
export const CUSTOM_STATUS_PROFILE_KEY = "org.matrix.msc4426.status";

/**
 * The custom status you set yourself, straight from your profile. Unlike the status shown next to your name, this
 * never is the automatic "On a call" one, so it's safe to edit and save again.
 * @param client - The Matrix client.
 * @returns Your status, or undefined if you haven't set one.
 */
export async function getOwnCustomStatus(client: MatrixClient): Promise<UserStatus | undefined> {
    const profile = await client.getExtendedProfile(client.getSafeUserId());
    const status = profile[CUSTOM_STATUS_PROFILE_KEY];
    if (typeof status !== "object" || status === null) return undefined;
    const { emoji, text } = status as Partial<UserStatus>;
    if (typeof emoji !== "string" || typeof text !== "string" || !emoji || !text) return undefined;
    return { emoji, text };
}

/**
 * Removes the custom status you set. The automatic "On a call" status is left alone.
 * @param client - The Matrix client.
 */
export async function clearOwnCustomStatus(client: MatrixClient): Promise<void> {
    await client.deleteExtendedProfileProperty(CUSTOM_STATUS_PROFILE_KEY);
}
