/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type MatrixClient } from "matrix-js-sdk/src/matrix";

import {
    AVATAR_ROTATION_EVENT_TYPE,
    type AvatarRotationContent,
    MAX_ROTATION_PICTURES,
    ROTATION_CHECK_MS,
    addRotationPictures,
    dueIndex,
    readRotation,
    removeRotationPicture,
    rotateAvatarIfDue,
    setRotationEnabled,
    setRotationInterval,
    startAvatarRotation,
} from "./avatarRotation";

const MIN = 60_000;
const pics = (n: number): string[] => Array.from({ length: n }, (_, i) => `mxc://hs/p${i}`);

/** A client whose account data updates when it's saved, like a real one after the echo comes back. */
function mkClient(content?: AvatarRotationContent): MatrixClient & { saved: () => AvatarRotationContent } {
    let stored = content;
    return {
        getAccountData: vi.fn(() => (stored ? { getContent: () => stored } : undefined)),
        setAccountData: vi.fn(async (_type: string, c: AvatarRotationContent) => {
            stored = c;
            return {};
        }),
        setAvatarUrl: vi.fn().mockResolvedValue({}),
        saved: () => stored!,
    } as unknown as MatrixClient & { saved: () => AvatarRotationContent };
}

describe("readRotation", () => {
    it("has safe defaults", () => {
        expect(readRotation(undefined)).toEqual({
            pictures: [],
            intervalMinutes: 30,
            enabled: false,
            index: 0,
            lastChangedTs: 0,
        });
    });

    it("drops junk, duplicates and anything past the limit", () => {
        const r = readRotation({
            pictures: ["mxc://hs/a", "https://evil", 5 as unknown as string, "mxc://hs/a", ...pics(30)],
            interval_minutes: 7,
            index: -1,
            enabled: "yes" as unknown as boolean,
        });
        expect(r.pictures).toHaveLength(MAX_ROTATION_PICTURES);
        expect(r.pictures[0]).toBe("mxc://hs/a");
        expect(r.intervalMinutes).toBe(30);
        expect(r.index).toBe(0);
        expect(r.enabled).toBe(false);
    });

    it("keeps the allowed intervals", () => {
        expect(readRotation({ interval_minutes: 15 }).intervalMinutes).toBe(15);
        expect(readRotation({ interval_minutes: 60 }).intervalMinutes).toBe(60);
    });
});

describe("dueIndex", () => {
    const base = readRotation({ pictures: pics(3), enabled: true, interval_minutes: 15, index: 2, last_changed_ts: 0 });

    it("waits for the interval, then wraps round to the first picture", () => {
        expect(dueIndex(base, 15 * MIN - 1)).toBeNull();
        expect(dueIndex(base, 15 * MIN)).toBe(0);
        expect(dueIndex({ ...base, index: 0 }, 15 * MIN)).toBe(1);
    });

    it("does nothing when off or with fewer than two pictures", () => {
        expect(dueIndex({ ...base, enabled: false }, 99 * MIN)).toBeNull();
        expect(dueIndex({ ...base, pictures: pics(1) }, 99 * MIN)).toBeNull();
    });
});

describe("rotateAvatarIfDue", () => {
    it("sets the next picture and saves when it changed", async () => {
        const cli = mkClient({ pictures: pics(3), enabled: true, interval_minutes: 30, index: 0, last_changed_ts: 0 });
        expect(await rotateAvatarIfDue(cli, 30 * MIN)).toBe(true);
        expect(cli.setAvatarUrl).toHaveBeenCalledWith("mxc://hs/p1");
        expect(cli.saved()).toMatchObject({ index: 1, last_changed_ts: 30 * MIN });
    });

    it("leaves the picture alone before it's due", async () => {
        const cli = mkClient({ pictures: pics(3), enabled: true, interval_minutes: 60, last_changed_ts: 0 });
        expect(await rotateAvatarIfDue(cli, 59 * MIN)).toBe(false);
        expect(cli.setAvatarUrl).not.toHaveBeenCalled();
        expect(cli.setAccountData).not.toHaveBeenCalled();
    });
});

describe("startAvatarRotation", () => {
    beforeEach(() => vi.useFakeTimers({ now: 0 }));
    afterEach(() => vi.useRealTimers());

    it("checks every minute until stopped", async () => {
        const cli = mkClient({ pictures: pics(2), enabled: true, interval_minutes: 15, index: 0, last_changed_ts: 0 });
        const stop = startAvatarRotation(cli);
        await vi.advanceTimersByTimeAsync(14 * ROTATION_CHECK_MS);
        expect(cli.setAvatarUrl).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(ROTATION_CHECK_MS);
        expect(cli.setAvatarUrl).toHaveBeenCalledWith("mxc://hs/p1");
        stop();
        await vi.advanceTimersByTimeAsync(60 * ROTATION_CHECK_MS);
        expect(cli.setAvatarUrl).toHaveBeenCalledTimes(1);
    });

    it("keeps going after an error", async () => {
        const cli = mkClient({ pictures: pics(2), enabled: true, interval_minutes: 15, last_changed_ts: 0 });
        vi.mocked(cli.setAvatarUrl).mockRejectedValueOnce(new Error("offline"));
        vi.setSystemTime(15 * MIN);
        const stop = startAvatarRotation(cli);
        await vi.advanceTimersByTimeAsync(0);
        expect(cli.setAvatarUrl).toHaveBeenCalledTimes(1);
        stop();
    });
});

describe("editing the rotation", () => {
    it("adds pictures without duplicates, up to the limit", async () => {
        const cli = mkClient({ pictures: pics(19) });
        await addRotationPictures(cli, ["mxc://hs/p0", "mxc://hs/new1", "mxc://hs/new2"]);
        expect(cli.saved().pictures).toHaveLength(20);
        expect(cli.saved().pictures![19]).toBe("mxc://hs/new1");
    });

    it("removes a picture, keeps pointing at the current one, and turns off below two", async () => {
        const cli = mkClient({ pictures: pics(3), enabled: true, index: 2 });
        await removeRotationPicture(cli, "mxc://hs/p0");
        expect(cli.saved()).toMatchObject({ pictures: ["mxc://hs/p1", "mxc://hs/p2"], index: 1, enabled: true });
        await removeRotationPicture(cli, "mxc://hs/p2");
        expect(cli.saved()).toMatchObject({ pictures: ["mxc://hs/p1"], index: 0, enabled: false });
        await removeRotationPicture(cli, "mxc://hs/missing");
        expect(cli.setAccountData).toHaveBeenCalledTimes(2);
    });

    it("changes the interval", async () => {
        const cli = mkClient({ pictures: pics(2) });
        await setRotationInterval(cli, 60);
        expect(cli.saved().interval_minutes).toBe(60);
    });

    it("turning on shows the first picture now; turning off keeps the pictures", async () => {
        const cli = mkClient({ pictures: pics(2), index: 1 });
        await setRotationEnabled(cli, true, 1234);
        expect(cli.saved()).toMatchObject({ enabled: true, index: 0, last_changed_ts: 1234 });
        expect(cli.setAvatarUrl).toHaveBeenCalledWith("mxc://hs/p0");
        await setRotationEnabled(cli, false);
        expect(cli.saved()).toMatchObject({ enabled: false, pictures: pics(2) });
        expect(cli.setAccountData).toHaveBeenLastCalledWith(AVATAR_ROTATION_EVENT_TYPE, expect.anything());
    });

    it("won't turn on with fewer than two pictures", async () => {
        const cli = mkClient({ pictures: pics(1) });
        await setRotationEnabled(cli, true);
        expect(cli.setAccountData).not.toHaveBeenCalled();
        expect(cli.setAvatarUrl).not.toHaveBeenCalled();
    });
});
