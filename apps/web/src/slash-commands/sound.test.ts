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
import { addSound } from "../holonet/sounds";

vi.mock("../holonet/sounds", () => ({
    addSound: vi.fn().mockResolvedValue(undefined),
    listSounds: vi.fn().mockReturnValue([]),
    playSound: vi.fn().mockResolvedValue(undefined),
    removeSound: vi.fn().mockResolvedValue(undefined),
}));

describe("/sound add", () => {
    const roomId = "!room:example.com";
    const link = "https://www.youtube.com/watch?v=9FLRHejWAo8";

    let client: ReturnType<typeof stubClient>;

    beforeEach(() => {
        client = stubClient();
        vi.mocked(addSound).mockClear();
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

    it("passes the start time and length through for YouTube links", () => {
        run(`add cackle ${link} 1:23 5`);
        expect(addSound).toHaveBeenCalledWith(client, roomId, "cackle", link, "1:23", "5");
    });

    it("rejects extra words", () => {
        expect(run(`add cackle ${link} 1:23 5 more`).error).toBeInstanceOf(UserFriendlyError);
    });
});
