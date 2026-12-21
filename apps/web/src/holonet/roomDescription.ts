/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { type MatrixClient, type Room } from "matrix-js-sdk/src/matrix";

import { getTopic } from "../hooks/room/useTopic";

/** Room state event holding the room's description, a short line on what the room is for, kept apart from its topic. */
export const ROOM_DESCRIPTION_EVENT_TYPE = "cloud.trevors.holonet.room_description";

/** Content of the room description state event. A missing or blank description means the room has none. */
export interface RoomDescriptionContent {
    /** The description as plain text */
    description?: string;
}

declare module "matrix-js-sdk/src/types" {
    export interface StateEvents {
        [ROOM_DESCRIPTION_EVENT_TYPE]: RoomDescriptionContent;
    }
}

/** Squashes runs of spaces and line breaks so the text reads as one short line. */
function oneLine(text: string | undefined): string | undefined {
    return text?.replace(/\s+/g, " ").trim() || undefined;
}

/**
 * The description saved in the room's settings, as typed, or an empty string when there is none.
 * @param room - The room.
 */
export function getSavedRoomDescription(room: Room): string {
    const description = room.currentState.getStateEvents(ROOM_DESCRIPTION_EVENT_TYPE, "")?.getContent()?.description;
    return typeof description === "string" ? description : "";
}

/**
 * Saves the room's description. An empty or blank description clears it, so the room falls back to its topic.
 * @param client - The Matrix client.
 * @param roomId - The room to save it in.
 * @param description - The new description.
 */
export async function setRoomDescription(client: MatrixClient, roomId: string, description: string): Promise<void> {
    const text = description.trim();
    await client.sendStateEvent(roomId, ROOM_DESCRIPTION_EVENT_TYPE, text ? { description: text } : {}, "");
}

/**
 * What a room is for, shown in a bar beside the room in the room list while it is hovered.
 * This is the description from the room's settings, or the room's topic when it has none, as one short line.
 * @param room - The room.
 * @returns The description, or undefined when the room has neither a description nor a topic.
 */
export function getRoomDescription(room: Room): string | undefined {
    return oneLine(getSavedRoomDescription(room)) ?? oneLine(getTopic(room)?.text);
}
