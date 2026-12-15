/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { vi, describe, it, expect, beforeEach, afterEach } from "vitest";
import { type MatrixClient } from "matrix-js-sdk/src/matrix";

import SdkConfig from "../SdkConfig";
import { resetAchievementsCacheForTests } from "./achievements";
import {
    ACHIEVEMENT_POLL_MS,
    checkOwnAchievements,
    getOwnAchievements,
    resetAchievementWatcherForTests,
    startAchievementWatcher,
    subscribeToOwnAchievements,
} from "./achievementWatcher";
import { showAchievementToasts } from "./achievementToasts";

vi.mock("./achievementToasts", () => ({ showAchievementToasts: vi.fn() }));

function mockClient(content: object): MatrixClient {
    return {
        getSafeUserId: () => "@me:server",
        getRoomIdForAlias: vi.fn().mockResolvedValue({ room_id: "!ach:server" }),
        getStateEvent: vi.fn().mockResolvedValue(content),
    } as unknown as MatrixClient;
}

describe("achievementWatcher", () => {
    beforeEach(() => {
        localStorage.clear();
        resetAchievementsCacheForTests();
        resetAchievementWatcherForTests();
        vi.mocked(showAchievementToasts).mockClear();
        SdkConfig.put({ holonet_achievements_room: "#achievements:server" });
    });
    afterEach(() => {
        SdkConfig.reset();
        vi.useRealTimers();
    });

    it("shows a toast for each new achievement, once per device", async () => {
        const listener = vi.fn();
        subscribeToOwnAchievements(listener);
        const cli = mockClient({ stats: { gifsSent: 21 }, unlocked: { gifs_5: 1, gifs_20: 2 } });

        await checkOwnAchievements(cli);
        expect(vi.mocked(showAchievementToasts).mock.calls[0][0].map((a) => a.id)).toEqual(["gifs_5", "gifs_20"]);
        expect(getOwnAchievements()?.stats.gifsSent).toBe(21);
        expect(listener).toHaveBeenCalledTimes(1);

        await checkOwnAchievements(cli);
        expect(showAchievementToasts).toHaveBeenCalledTimes(1);
    });

    it("does nothing when achievements aren't set up", async () => {
        SdkConfig.reset();
        await checkOwnAchievements(mockClient({}));
        expect(showAchievementToasts).not.toHaveBeenCalled();
        expect(getOwnAchievements()).toBeNull();
    });

    it("checks now and then every minute until stopped", async () => {
        vi.useFakeTimers();
        const cli = mockClient({});
        const stop = startAchievementWatcher(cli);
        await vi.advanceTimersByTimeAsync(0);
        expect(cli.getStateEvent).toHaveBeenCalledTimes(1);
        await vi.advanceTimersByTimeAsync(ACHIEVEMENT_POLL_MS);
        expect(cli.getStateEvent).toHaveBeenCalledTimes(2);
        stop();
        await vi.advanceTimersByTimeAsync(ACHIEVEMENT_POLL_MS * 3);
        expect(cli.getStateEvent).toHaveBeenCalledTimes(2);
    });
});
