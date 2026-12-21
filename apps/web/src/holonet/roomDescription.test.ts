/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { describe, expect, it, vi } from "vitest";
import { EventType, type MatrixClient, MatrixEvent, Room } from "matrix-js-sdk/src/matrix";

import {
    getRoomDescription,
    getSavedRoomDescription,
    ROOM_DESCRIPTION_EVENT_TYPE,
    setRoomDescription,
} from "./roomDescription";

function roomWithTopic(content?: object, descriptionContent?: object): Room {
    const client = { getUserId: () => "@me:example.org" } as unknown as MatrixClient;
    const room = new Room("!room:example.org", client, "@me:example.org");
    const events: [string, object | undefined][] = [
        [EventType.RoomTopic, content],
        [ROOM_DESCRIPTION_EVENT_TYPE, descriptionContent],
    ];
    for (const [type, eventContent] of events) {
        if (!eventContent) continue;
        room.currentState.setStateEvents([
            new MatrixEvent({
                type,
                state_key: "",
                room_id: room.roomId,
                sender: "@me:example.org",
                content: eventContent,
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

describe("getRoomDescription with a saved description", () => {
    it("prefers the description over the topic", () => {
        const room = roomWithTopic({ topic: "Topic" }, { description: "What this room is for" });
        expect(getRoomDescription(room)).toBe("What this room is for");
    });

    it("uses the description when the room has no topic", () => {
        expect(getRoomDescription(roomWithTopic(undefined, { description: " Games\n night " }))).toBe("Games night");
    });

    it("falls back to the topic when the description is blank or cleared", () => {
        expect(getRoomDescription(roomWithTopic({ topic: "Topic" }, { description: "  " }))).toBe("Topic");
        expect(getRoomDescription(roomWithTopic({ topic: "Topic" }, {}))).toBe("Topic");
    });

    it("ignores a description that isn't text", () => {
        expect(getRoomDescription(roomWithTopic({ topic: "Topic" }, { description: 42 }))).toBe("Topic");
    });
});

describe("getSavedRoomDescription", () => {
    it("returns the description as typed", () => {
        expect(getSavedRoomDescription(roomWithTopic(undefined, { description: "Line one\nLine two" }))).toBe(
            "Line one\nLine two",
        );
    });

    it("returns an empty string when there is none", () => {
        expect(getSavedRoomDescription(roomWithTopic({ topic: "Topic" }))).toBe("");
    });
});

describe("setRoomDescription", () => {
    it("saves the trimmed description", async () => {
        const client = { sendStateEvent: vi.fn().mockResolvedValue({}) } as unknown as MatrixClient;
        await setRoomDescription(client, "!room:example.org", "  For games  ");
        expect(client.sendStateEvent).toHaveBeenCalledWith(
            "!room:example.org",
            ROOM_DESCRIPTION_EVENT_TYPE,
            { description: "For games" },
            "",
        );
    });

    it("clears the description when it is blank", async () => {
        const client = { sendStateEvent: vi.fn().mockResolvedValue({}) } as unknown as MatrixClient;
        await setRoomDescription(client, "!room:example.org", "   ");
        expect(client.sendStateEvent).toHaveBeenCalledWith("!room:example.org", ROOM_DESCRIPTION_EVENT_TYPE, {}, "");
    });
});
