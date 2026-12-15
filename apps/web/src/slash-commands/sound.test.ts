/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { describe, it, expect, beforeEach, vi } from "vitest";
import { stubClient } from "test-utils";

import { soundCommand } from "./sound";
import { UserFriendlyError } from "../i18n";
import { addSound, playSound } from "../holonet/sounds";
import { joinSoundboardRoom } from "../holonet/soundboardRoom";

vi.mock("../holonet/sounds", () => ({
    addSound: vi.fn().mockResolvedValue(undefined),
    listSounds: vi.fn().mockReturnValue([]),
    playSound: vi.fn().mockResolvedValue(undefined),
    removeSound: vi.fn().mockResolvedValue(undefined),
}));

const SOUND_ROOM = { roomId: "!sounds:example.com" };
vi.mock("../holonet/soundboardRoom", () => ({
    joinSoundboardRoom: vi.fn(),
}));

describe("/sound add", () => {
    const roomId = "!room:example.com";
    const link = "https://www.youtube.com/watch?v=9FLRHejWAo8";

    let client: ReturnType<typeof stubClient>;

    beforeEach(() => {
        client = stubClient();
        vi.mocked(addSound).mockClear();
        vi.mocked(joinSoundboardRoom).mockResolvedValue(SOUND_ROOM as never);
    });

    function run(args: string) {
        return soundCommand.run(client, roomId, null, args);
    }

    it("explains a missing name when only a link is given", () => {
        const result = run(`add ${link}`);
        expect(result.error).toBeInstanceOf(UserFriendlyError);
        expect((result.error as UserFriendlyError).message).toMatch(/name before the link/);
        expect(addSound).not.toHaveBeenCalled();
    });

    it("adds to the shared soundboard, passing the YouTube start and length through", async () => {
        await run(`add cackle ${link} 1:23 5`).promise;
        expect(addSound).toHaveBeenCalledWith(client, SOUND_ROOM.roomId, "cackle", link, "1:23", "5");
    });

    it("plays a shared sound into this room's call", async () => {
        await run("cackle").promise;
        expect(playSound).toHaveBeenCalledWith(client, SOUND_ROOM, "cackle", roomId);
    });

    it("explains when the soundboard isn't set up", async () => {
        vi.mocked(joinSoundboardRoom).mockResolvedValue(null);
        await expect(run("cackle").promise).rejects.toThrow(UserFriendlyError);
    });

    it("rejects extra words", () => {
        expect(run(`add cackle ${link} 1:23 5 more`).error).toBeInstanceOf(UserFriendlyError);
    });
});
