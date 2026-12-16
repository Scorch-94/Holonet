/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { describe, expect, it } from "vitest";
import { EventType, type MatrixClient, MatrixEvent, Room } from "matrix-js-sdk/src/matrix";

import { getRoomDescription } from "./roomDescription";

function roomWithTopic(content?: object): Room {
    const client = { getUserId: () => "@me:example.org" } as unknown as MatrixClient;
    const room = new Room("!room:example.org", client, "@me:example.org");
    if (content) {
        room.currentState.setStateEvents([
            new MatrixEvent({
                type: EventType.RoomTopic,
                state_key: "",
                room_id: room.roomId,
                sender: "@me:example.org",
                content,
            }),
        ]);
    }
    return room;
}

describe("getRoomDescription", () => {
    it("returns the room's topic", () => {
        expect(getRoomDescription(roomWithTopic({ topic: "Talk about games here" }))).toBe("Talk about games here");
    });

    it("squashes line breaks and extra spaces into one line", () => {
        expect(getRoomDescription(roomWithTopic({ topic: "  Games\n\nand   more  " }))).toBe("Games and more");
    });

    it("returns undefined when the room has no topic", () => {
        expect(getRoomDescription(roomWithTopic())).toBeUndefined();
    });

    it("returns undefined when the topic is blank", () => {
        expect(getRoomDescription(roomWithTopic({ topic: "   " }))).toBeUndefined();
    });
});
