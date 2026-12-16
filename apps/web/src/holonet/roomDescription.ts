/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { type Room } from "matrix-js-sdk/src/matrix";

import { getTopic } from "../hooks/room/useTopic";

/**
 * What a room is for, shown in a bar beside the room in the room list while it is hovered.
 * This is the room's topic as plain text, with runs of spaces and line breaks squashed so it reads as one short line.
 * @param room - The room.
 * @returns The description, or undefined when the room has no topic.
 */
export function getRoomDescription(room: Room): string | undefined {
    const text = getTopic(room)?.text?.replace(/\s+/g, " ").trim();
    return text || undefined;
}
