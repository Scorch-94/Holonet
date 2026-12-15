/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { describe, it, expect, afterEach, vi } from "vitest";
import { type MatrixClient, type Room } from "matrix-js-sdk/src/matrix";

import SdkConfig from "../SdkConfig";
import { createSoundboardRoom, findSoundboardRoom, joinSoundboardRoom, soundboardAlias } from "./soundboardRoom";
import { SOUND_EVENT_TYPE } from "./sounds";

function mkRoom(roomId: string, alias: string | null, membership = "join", alt: string[] = []): Room {
    return {
        roomId,
        getCanonicalAlias: () => alias,
        getAltAliases: () => alt,
        getMyMembership: () => membership,
    } as unknown as Room;
}

function mkClient(rooms: Room[] = []): MatrixClient {
    return {
        getDomain: () => "trevors.cloud",
        getRooms: () => rooms,
        joinRoom: vi.fn(),
        createRoom: vi.fn().mockResolvedValue({ room_id: "!new:trevors.cloud" }),
    } as unknown as MatrixClient;
}

afterEach(() => SdkConfig.reset());

describe("soundboardAlias", () => {
    it("defaults to #soundboard on the user's server and can be configured", () => {
        expect(soundboardAlias(mkClient())).toBe("#soundboard:trevors.cloud");
        SdkConfig.put({ holonet_soundboard_room: "#sounds:example.org" });
        expect(soundboardAlias(mkClient())).toBe("#sounds:example.org");
    });
});

describe("findSoundboardRoom and joinSoundboardRoom", () => {
    const board = mkRoom("!board:trevors.cloud", "#soundboard:trevors.cloud");

    it("finds a joined room by its main or alternative alias", () => {
        expect(findSoundboardRoom(mkClient([mkRoom("!x:t", "#x:t"), board]))).toBe(board);
        const alt = mkRoom("!alt:t", null, "join", ["#soundboard:trevors.cloud"]);
        expect(findSoundboardRoom(mkClient([alt]))).toBe(alt);
        expect(findSoundboardRoom(mkClient([mkRoom("!b:t", "#soundboard:trevors.cloud", "leave")]))).toBeNull();
    });

    it("joins by alias when not joined, and returns null when there's no such room", async () => {
        const client = mkClient();
        vi.mocked(client.joinRoom).mockResolvedValue(board);
        expect(await joinSoundboardRoom(client)).toBe(board);
        expect(client.joinRoom).toHaveBeenCalledWith("#soundboard:trevors.cloud");

        vi.mocked(client.joinRoom).mockRejectedValue(Object.assign(new Error("nope"), { errcode: "M_NOT_FOUND" }));
        expect(await joinSoundboardRoom(client)).toBeNull();

        vi.mocked(client.joinRoom).mockRejectedValue(Object.assign(new Error("down"), { errcode: "M_UNKNOWN" }));
        await expect(joinSoundboardRoom(client)).rejects.toThrow("down");
    });

    it("doesn't join again when already in the room", async () => {
        const client = mkClient([board]);
        expect(await joinSoundboardRoom(client)).toBe(board);
        expect(client.joinRoom).not.toHaveBeenCalled();
    });
});

describe("createSoundboardRoom", () => {
    it("makes a public room with the alias where everyone can add sounds", async () => {
        const client = mkClient();
        expect(await createSoundboardRoom(client)).toBe("!new:trevors.cloud");
        const opts = vi.mocked(client.createRoom).mock.calls[0][0];
        expect(opts.room_alias_name).toBe("soundboard");
        expect(opts.preset).toBe("public_chat");
        expect(opts.power_level_content_override?.events?.[SOUND_EVENT_TYPE]).toBe(0);
        expect(opts.power_level_content_override?.events?.["m.room.power_levels"]).toBe(100);
    });
});
