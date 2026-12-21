/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { describe, it, expect, vi, beforeEach } from "vitest";
import { type MatrixClient, MatrixEvent } from "matrix-js-sdk/src/matrix";

import {
    bundledNotificationSoundUrl,
    getNotificationSoundChoice,
    isBundledNotificationSound,
    NOTIFICATION_SOUND_EVENT_TYPE,
    notificationSoundUrl,
    setCustomNotificationSound,
    setNotificationSound,
} from "./notificationSounds";

describe("notification sounds", () => {
    let content: object | undefined;
    let client: MatrixClient;

    beforeEach(() => {
        content = undefined;
        client = {
            getAccountData: vi.fn((type: string) =>
                type === NOTIFICATION_SOUND_EVENT_TYPE && content ? new MatrixEvent({ type, content }) : undefined,
            ),
            setAccountData: vi.fn().mockResolvedValue({}),
            uploadContent: vi.fn().mockResolvedValue({ content_uri: "mxc://server/sound" }),
            mxcUrlToHttp: vi.fn((mxc: string) => mxc.replace("mxc://", "https://server/_matrix/media/")),
        } as unknown as MatrixClient;
    });

    it("knows the bundled sounds", () => {
        expect(isBundledNotificationSound("chime")).toBe(true);
        expect(isBundledNotificationSound("classic")).toBe(false);
        expect(isBundledNotificationSound(42)).toBe(false);
        expect(bundledNotificationSoundUrl("ping")).toBe("media/holonet/notification-ping.mp3");
    });

    it("uses Element's sound when nothing, or nothing valid, was picked", () => {
        expect(getNotificationSoundChoice(client)).toEqual({ sound: "classic" });
        expect(notificationSoundUrl(client)).toBeNull();

        content = { sound: "kazoo" };
        expect(getNotificationSoundChoice(client).sound).toBe("classic");

        content = { sound: "custom", url: "https://evil.example/sound.mp3" };
        expect(getNotificationSoundChoice(client)).toEqual({ sound: "classic" });
        expect(notificationSoundUrl(client)).toBeNull();
    });

    it("plays a bundled sound you picked", () => {
        content = { sound: "droplet" };
        expect(notificationSoundUrl(client)).toBe("media/holonet/notification-droplet.mp3");
    });

    it("plays your own file from the homeserver", () => {
        content = { sound: "custom", url: "mxc://server/abc", name: "beep.ogg" };
        expect(getNotificationSoundChoice(client)).toEqual({
            sound: "custom",
            url: "mxc://server/abc",
            name: "beep.ogg",
        });
        expect(notificationSoundUrl(client)).toBe("https://server/_matrix/media/server/abc");
    });

    it("keeps your own file when you pick another sound, so you can go back to it", async () => {
        content = { sound: "custom", url: "mxc://server/abc", name: "beep.ogg" };
        await setNotificationSound(client, "chime");
        expect(client.setAccountData).toHaveBeenCalledWith(NOTIFICATION_SOUND_EVENT_TYPE, {
            sound: "chime",
            url: "mxc://server/abc",
            name: "beep.ogg",
        });
    });

    it("won't go back to a file of your own when there isn't one", async () => {
        await expect(setNotificationSound(client, "custom")).rejects.toThrow();
        expect(client.setAccountData).not.toHaveBeenCalled();
    });

    it("uploads your own file and picks it", async () => {
        const file = new File(["x"], "beep.ogg", { type: "video/ogg" });
        await setCustomNotificationSound(client, file);
        expect(client.uploadContent).toHaveBeenCalledWith(file, { type: "audio/ogg" });
        expect(client.setAccountData).toHaveBeenCalledWith(NOTIFICATION_SOUND_EVENT_TYPE, {
            sound: "custom",
            url: "mxc://server/sound",
            name: "beep.ogg",
        });
    });
});
