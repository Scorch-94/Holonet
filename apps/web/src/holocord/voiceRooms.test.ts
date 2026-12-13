/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { describe, expect, it, vi } from "vitest";
import { type MatrixClient, MatrixEvent, Room } from "matrix-js-sdk/src/matrix";

import { isVoiceRoom, setVoiceRoom, VOICE_ROOM_EVENT_TYPE } from "./voiceRooms";

function makeRoom(content?: object): Room {
    const client = { getUserId: () => "@me:example.org" } as unknown as MatrixClient;
    const room = new Room("!room:example.org", client, "@me:example.org");
    if (content) {
        room.currentState.setStateEvents([
            new MatrixEvent({
                type: VOICE_ROOM_EVENT_TYPE,
                state_key: "",
                content,
                room_id: room.roomId,
                sender: "@admin:example.org",
                event_id: "$voice",
            }),
        ]);
    }
    return room;
}

describe("isVoiceRoom", () => {
    it("is false for an ordinary room", () => {
        expect(isVoiceRoom(makeRoom())).toBe(false);
    });

    it("is true when the room is marked as a voice room", () => {
        expect(isVoiceRoom(makeRoom({ enabled: true }))).toBe(true);
    });

    it("is false when the marker was turned off", () => {
        expect(isVoiceRoom(makeRoom({ enabled: false }))).toBe(false);
        expect(isVoiceRoom(makeRoom({}))).toBe(false);
    });

    it("is true for video rooms", () => {
        const room = makeRoom();
        vi.spyOn(room, "isCallRoom").mockReturnValue(true);
        expect(isVoiceRoom(room)).toBe(true);
    });
});

describe("setVoiceRoom", () => {
    const makeClient = () => ({ sendStateEvent: vi.fn().mockResolvedValue({}) }) as unknown as MatrixClient;

    it.each([
        ["on", true],
        [" ON ", true],
        ["off", false],
        ["disable", false],
    ])("sets %j as enabled=%s", async (input, enabled) => {
        const client = makeClient();
        await setVoiceRoom(client, "!room:example.org", input);
        expect(client.sendStateEvent).toHaveBeenCalledWith("!room:example.org", VOICE_ROOM_EVENT_TYPE, { enabled }, "");
    });

    it("rejects anything else", async () => {
        const client = makeClient();
        await expect(setVoiceRoom(client, "!room:example.org", "maybe")).rejects.toThrow();
        expect(client.sendStateEvent).not.toHaveBeenCalled();
    });
});
