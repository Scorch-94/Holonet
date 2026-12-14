/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { readFileSync } from "node:fs";
import { vi, describe, it, expect, beforeEach, afterEach } from "vitest";
import { type MatrixClient, MatrixError } from "matrix-js-sdk/src/matrix";

import SdkConfig from "../SdkConfig";
import {
    ACHIEVEMENTS,
    ACHIEVEMENTS_STATE_EVENT_TYPE,
    fetchAchievements,
    getAchievementsRoomId,
    normaliseRecord,
    resetAchievementsCacheForTests,
    unlockedAchievements,
} from "./achievements";

function mockClient(): MatrixClient {
    return {
        getRoomIdForAlias: vi.fn().mockResolvedValue({ room_id: "!ach:server" }),
        getStateEvent: vi.fn(),
    } as unknown as MatrixClient;
}

describe("achievements", () => {
    beforeEach(() => {
        resetAchievementsCacheForTests();
        SdkConfig.put({ holonet_achievements_room: "#achievements:server" });
    });
    afterEach(() => SdkConfig.reset());

    it("matches the bot's list of achievements", () => {
        const bot = JSON.parse(
            readFileSync(
                new URL("../../../../holonet/server/achievements-bot/achievements.json", import.meta.url),
                "utf8",
            ),
        );
        expect(bot.stateEventType).toBe(ACHIEVEMENTS_STATE_EVENT_TYPE);
        expect(ACHIEVEMENTS.map(({ id, stat, threshold, tier }) => ({ id, stat, threshold, tier }))).toEqual(
            bot.achievements,
        );
    });

    it("has GIF achievements at 5, 20, 100 and 200", () => {
        expect(ACHIEVEMENTS.filter((a) => a.stat === "gifsSent").map((a) => a.threshold)).toEqual([5, 20, 100, 200]);
    });

    it("cleans up stored records", () => {
        expect(
            normaliseRecord({ stats: { gifsSent: 7.9, bad: -1, str: "3" }, unlocked: { gifs_5: 10, x: "y" } }),
        ).toEqual({ stats: { gifsSent: 7 }, unlocked: { gifs_5: 10 } });
        expect(normaliseRecord(undefined)).toEqual({ stats: {}, unlocked: {} });
    });

    it("lists unlocked achievements in display order", () => {
        const ids = unlockedAchievements({ stats: {}, unlocked: { gifs_20: 2, gifs_5: 1, unknown: 3 } }).map(
            (a) => a.id,
        );
        expect(ids).toEqual(["gifs_5", "gifs_20"]);
        expect(unlockedAchievements(null)).toEqual([]);
    });

    describe("getAchievementsRoomId", () => {
        it("is null when no room is configured", async () => {
            SdkConfig.reset();
            expect(await getAchievementsRoomId(mockClient())).toBeNull();
        });

        it("resolves the alias once", async () => {
            const cli = mockClient();
            expect(await getAchievementsRoomId(cli)).toBe("!ach:server");
            expect(await getAchievementsRoomId(cli)).toBe("!ach:server");
            expect(cli.getRoomIdForAlias).toHaveBeenCalledTimes(1);
        });

        it("uses a room id as is", async () => {
            SdkConfig.put({ holonet_achievements_room: "!direct:server" });
            const cli = mockClient();
            expect(await getAchievementsRoomId(cli)).toBe("!direct:server");
            expect(cli.getRoomIdForAlias).not.toHaveBeenCalled();
        });

        it("tries again after a failed lookup", async () => {
            const cli = mockClient();
            vi.mocked(cli.getRoomIdForAlias).mockRejectedValueOnce(new Error("not found"));
            expect(await getAchievementsRoomId(cli)).toBeNull();
            expect(await getAchievementsRoomId(cli)).toBe("!ach:server");
        });
    });

    describe("fetchAchievements", () => {
        it("reads the person's state event", async () => {
            const cli = mockClient();
            vi.mocked(cli.getStateEvent).mockResolvedValue({ stats: { gifsSent: 6 }, unlocked: { gifs_5: 1 } });
            expect(await fetchAchievements(cli, "@alice:server")).toEqual({
                stats: { gifsSent: 6 },
                unlocked: { gifs_5: 1 },
            });
            expect(cli.getStateEvent).toHaveBeenCalledWith(
                "!ach:server",
                ACHIEVEMENTS_STATE_EVENT_TYPE,
                "@alice:server",
            );
        });

        it("gives an empty record when the bot hasn't counted anything yet", async () => {
            const cli = mockClient();
            vi.mocked(cli.getStateEvent).mockRejectedValue(new MatrixError({ errcode: "M_NOT_FOUND" }, 404));
            expect(await fetchAchievements(cli, "@alice:server")).toEqual({ stats: {}, unlocked: {} });
        });

        it("gives null when the room can't be read", async () => {
            const cli = mockClient();
            vi.mocked(cli.getStateEvent).mockRejectedValue(new MatrixError({ errcode: "M_FORBIDDEN" }, 403));
            expect(await fetchAchievements(cli, "@alice:server")).toBeNull();
        });
    });
});
