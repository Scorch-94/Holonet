/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { render, screen } from "test-utils-rtl";
import { createTestClient, withClientContextRenderOptions } from "test-utils";
import userEvent from "@testing-library/user-event";
import { MatrixEvent } from "matrix-js-sdk/src/matrix";

import { HolonetNotificationSound } from "./HolonetNotificationSound";
import { NOTIFICATION_SOUND_EVENT_TYPE } from "../../../holonet/notificationSounds";

describe("<HolonetNotificationSound />", () => {
    const client = createTestClient();
    let content: object | undefined;
    let played: string[];

    beforeEach(() => {
        content = undefined;
        played = [];
        client.getAccountData = vi.fn((type: string) =>
            type === NOTIFICATION_SOUND_EVENT_TYPE && content ? new MatrixEvent({ type, content }) : undefined,
        ) as any;
        client.setAccountData = vi.fn().mockResolvedValue({});
        client.uploadContent = vi.fn().mockResolvedValue({ content_uri: "mxc://server/mine" });
        vi.spyOn(window, "Audio").mockImplementation(function (this: unknown, url?: string) {
            played.push(url!);
            return { play: () => Promise.resolve() } as unknown as HTMLAudioElement;
        } as any);
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    const renderSetting = () => render(<HolonetNotificationSound />, withClientContextRenderOptions(client));

    it("lists Element's sound and the bundled sounds, with Element's picked by default", () => {
        renderSetting();
        expect(screen.getAllByRole("radio")).toHaveLength(6);
        expect(screen.getByRole("radio", { name: "Classic (Element)" })).toBeChecked();
        expect(screen.queryByRole("radio", { name: /Your own sound/ })).not.toBeInTheDocument();
    });

    it("saves and plays the sound you pick", async () => {
        renderSetting();
        await userEvent.click(screen.getByRole("radio", { name: "Comlink" }));
        expect(client.setAccountData).toHaveBeenCalledWith(NOTIFICATION_SOUND_EVENT_TYPE, {
            sound: "comlink",
            url: undefined,
            name: undefined,
        });
        expect(played).toEqual(["media/holonet/notification-comlink.mp3"]);
    });

    it("plays a sound without picking it", async () => {
        renderSetting();
        await userEvent.click(screen.getByRole("button", { name: "Play Chime" }));
        expect(played).toEqual(["media/holonet/notification-chime.mp3"]);
        expect(client.setAccountData).not.toHaveBeenCalled();
    });

    it("shows your own file when you have one", () => {
        content = { sound: "custom", url: "mxc://server/mine", name: "beep.ogg" };
        renderSetting();
        expect(screen.getByRole("radio", { name: "Your own sound (beep.ogg)" })).toBeChecked();
    });

    it("uploads a sound file of your own", async () => {
        renderSetting();
        const file = new File(["x"], "beep.mp3", { type: "audio/mpeg" });
        await userEvent.upload(screen.getByTestId("holonet-notification-sound-file"), file);
        expect(client.uploadContent).toHaveBeenCalledWith(file, { type: "audio/mpeg" });
        expect(client.setAccountData).toHaveBeenCalledWith(NOTIFICATION_SOUND_EVENT_TYPE, {
            sound: "custom",
            url: "mxc://server/mine",
            name: "beep.mp3",
        });
    });

    it("turns away a file that's too big", async () => {
        renderSetting();
        const file = new File([new Uint8Array(3 * 1024 * 1024)], "song.mp3", { type: "audio/mpeg" });
        await userEvent.upload(screen.getByTestId("holonet-notification-sound-file"), file);
        expect(client.uploadContent).not.toHaveBeenCalled();
        expect(screen.getByRole("alert")).toHaveTextContent("too big");
    });

    it("says so when the sound can't be saved", async () => {
        client.setAccountData = vi.fn().mockRejectedValue(new Error("offline"));
        renderSetting();
        await userEvent.click(screen.getByRole("radio", { name: "Ping" }));
        expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't save");
    });
});
