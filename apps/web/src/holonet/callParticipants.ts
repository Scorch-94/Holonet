/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { type CallParticipant } from "@element-hq/web-shared-components";
import { type MatrixClient, type RoomMember } from "matrix-js-sdk/src/matrix";

import { mediaFromMxc } from "../customisations/Media";
import SettingsStore from "../settings/SettingsStore";

/** Avatar thumbnail size: the list shows 20px avatars, doubled for high-density screens. */
const AVATAR_THUMBNAIL_PX = 40;

/**
 * Lists the people in a room's call for showing under the room in the room list, sorted by name.
 * @param participants - The call's participants, as members mapped to their devices in the call.
 * @param client - The Matrix client, used to build avatar URLs.
 * @returns The participants, or undefined when nobody is in the call.
 */
export function getCallParticipants(
    participants: Map<RoomMember, Set<string>> | undefined,
    client: MatrixClient,
): CallParticipant[] | undefined {
    if (!participants?.size) return undefined;

    const lowBandwidth = SettingsStore.getValue("lowBandwidth");
    return [...participants.keys()]
        .map((member): CallParticipant => {
            const mxc = member.getMxcAvatarUrl();
            const avatarUrl =
                mxc && !lowBandwidth
                    ? (mediaFromMxc(mxc, client).getThumbnailOfSourceHttp(
                          AVATAR_THUMBNAIL_PX,
                          AVATAR_THUMBNAIL_PX,
                          "crop",
                      ) ?? undefined)
                    : undefined;
            return { id: member.userId, name: member.name || member.userId, avatarUrl };
        })
        .sort((a, b) => a.name.localeCompare(b.name));
}
