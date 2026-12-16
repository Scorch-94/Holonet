/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { type MatrixClient, Method, SetPresence } from "matrix-js-sdk/src/matrix";
import { encodeUri } from "matrix-js-sdk/src/utils";
import { UnstableValue } from "matrix-js-sdk/src/NamespacedValue";

/** Account data holding the status you picked in the status bar, so every device you're signed in on agrees. */
export const PRESENCE_CHOICE_EVENT_TYPE = "cloud.trevors.holonet.presence";

/** The statuses you can pick. "online" means automatic: online while active, away after a few idle minutes. */
export type PresenceChoice = "online" | "unavailable" | "busy" | "offline";

export interface PresenceChoiceContent {
    presence?: PresenceChoice;
}

declare module "matrix-js-sdk/src/types" {
    export interface AccountDataEvents {
        [PRESENCE_CHOICE_EVENT_TYPE]: PresenceChoiceContent;
    }
}

/** Do not disturb is MSC3026's busy presence, which the homeserver has to switch on. */
export const BUSY_PRESENCE = new UnstableValue("busy", "org.matrix.msc3026.busy");
const BUSY_PRESENCE_FEATURE = "org.matrix.msc3026.busy_presence";

const CHOICES: PresenceChoice[] = ["online", "unavailable", "busy", "offline"];

/**
 * The status you picked, or "online" (automatic) if you haven't picked one.
 * @param client - The Matrix client.
 */
export function getPresenceChoice(client: MatrixClient | null | undefined): PresenceChoice {
    const choice = client?.getAccountData(PRESENCE_CHOICE_EVENT_TYPE)?.getContent<PresenceChoiceContent>()?.presence;
    return choice && CHOICES.includes(choice) ? choice : "online";
}

/**
 * The presence to send instead of the activity-based one, or null to send the activity-based one.
 * @param client - The Matrix client.
 */
export function presenceOverride(client: MatrixClient | null | undefined): SetPresence | null {
    return overrideFor(getPresenceChoice(client));
}

function overrideFor(choice: PresenceChoice): SetPresence | null {
    switch (choice) {
        case "unavailable":
            return SetPresence.Unavailable;
        case "offline":
            return SetPresence.Offline;
        case "busy":
            // The SDK's enum doesn't know busy, but the homeserver takes it as a presence value
            return BUSY_PRESENCE.unstable as SetPresence;
        default:
            return null;
    }
}

/**
 * Whether the homeserver accepts the busy presence used for Do not disturb.
 * @param client - The Matrix client.
 */
export async function supportsBusyPresence(client: MatrixClient): Promise<boolean> {
    try {
        return await client.doesServerSupportUnstableFeature(BUSY_PRESENCE_FEATURE);
    } catch {
        return false;
    }
}

/**
 * Saves the status you picked and tells the homeserver straight away, rather than at the next sync.
 * @param client - The Matrix client.
 * @param choice - The status you picked.
 */
export async function setPresenceChoice(client: MatrixClient, choice: PresenceChoice): Promise<void> {
    await client.setAccountData(PRESENCE_CHOICE_EVENT_TYPE, { presence: choice });
    // Picking a status is itself activity, so automatic starts out online
    const presence = overrideFor(choice) ?? SetPresence.Online;
    await client.setSyncPresence(presence);
    // client.setPresence() refuses busy, so send the request ourselves
    const path = encodeUri("/presence/$userId/status", { $userId: client.getSafeUserId() });
    await client.http.authedRequest(Method.Put, path, undefined, { presence });
}
