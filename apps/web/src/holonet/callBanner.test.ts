/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { describe, it, expect, afterEach, vi } from "vitest";
import { type MatrixClient, type Room } from "matrix-js-sdk/src/matrix";

import SettingsStore from "../settings/SettingsStore";
import { UserFriendlyError } from "../languageHandler";
import { CALL_BANNER_EVENT_TYPE, MAX_BANNER_BYTES, getCallBannerUrl, setCallBanner } from "./callBanner";

vi.mock("../customisations/Media", () => ({
    mediaFromMxc: (mxc: string) => ({ srcHttp: `https://media.example/${mxc.replace("mxc://", "")}` }),
}));

/** Builds a room whose call banner state has the given content. */
function mkRoom(content?: object): Room {
    return {
        currentState: {
            getStateEvents: (type: string) =>
                type === CALL_BANNER_EVENT_TYPE && content ? { getContent: () => content } : null,
        },
    } as unknown as Room;
}

/** Builds a client stub that records state events and uploads. */
function mkClient(): MatrixClient {
    return {
        sendStateEvent: vi.fn().mockResolvedValue({}),
        uploadContent: vi.fn().mockResolvedValue({ content_uri: "mxc://trevors.cloud/uploaded" }),
    } as unknown as MatrixClient;
}

describe("getCallBannerUrl", () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it("returns the full image URL for the room's banner", () => {
        vi.spyOn(SettingsStore, "getValue").mockReturnValue(false);
        expect(getCallBannerUrl(mkRoom({ url: "mxc://trevors.cloud/gif" }), mkClient())).toBe(
            "https://media.example/trevors.cloud/gif",
        );
    });

    it("returns undefined without a banner, after it was cleared, or for a non-mxc URL", () => {
        vi.spyOn(SettingsStore, "getValue").mockReturnValue(false);
        expect(getCallBannerUrl(mkRoom(), mkClient())).toBeUndefined();
        expect(getCallBannerUrl(mkRoom({}), mkClient())).toBeUndefined();
        expect(getCallBannerUrl(mkRoom({ url: "https://example.org/x.gif" }), mkClient())).toBeUndefined();
    });

    it("skips the banner in low bandwidth mode", () => {
        vi.spyOn(SettingsStore, "getValue").mockReturnValue(true);
        expect(getCallBannerUrl(mkRoom({ url: "mxc://trevors.cloud/gif" }), mkClient())).toBeUndefined();
    });
});

describe("setCallBanner", () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it("clears the banner", async () => {
        const client = mkClient();
        await setCallBanner(client, "!room:trevors.cloud", " Clear ");
        expect(client.sendStateEvent).toHaveBeenCalledWith("!room:trevors.cloud", CALL_BANNER_EVENT_TYPE, {}, "");
    });

    it("uses an mxc:// URL as it is", async () => {
        const client = mkClient();
        await setCallBanner(client, "!room:trevors.cloud", "mxc://trevors.cloud/gif");
        expect(client.sendStateEvent).toHaveBeenCalledWith(
            "!room:trevors.cloud",
            CALL_BANNER_EVENT_TYPE,
            { url: "mxc://trevors.cloud/gif" },
            "",
        );
    });

    it("downloads a web image and uploads it to the homeserver", async () => {
        const blob = new Blob(["GIF89a"], { type: "image/gif" });
        vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, blob: () => Promise.resolve(blob) }));
        const client = mkClient();

        await setCallBanner(client, "!room:trevors.cloud", "https://example.org/dance.gif");

        expect(client.uploadContent).toHaveBeenCalledWith(blob, { type: "image/gif" });
        expect(client.sendStateEvent).toHaveBeenCalledWith(
            "!room:trevors.cloud",
            CALL_BANNER_EVENT_TYPE,
            { url: "mxc://trevors.cloud/uploaded" },
            "",
        );
    });

    it("rejects links that aren't images, are too large, or can't be downloaded", async () => {
        const client = mkClient();

        await expect(setCallBanner(client, "!r:t", "http://example.org/x.gif")).rejects.toBeInstanceOf(
            UserFriendlyError,
        );

        vi.stubGlobal(
            "fetch",
            vi.fn().mockResolvedValue({ ok: true, blob: () => Promise.resolve(new Blob(["<html>"], { type: "text/html" })) }),
        );
        await expect(setCallBanner(client, "!r:t", "https://example.org/page")).rejects.toBeInstanceOf(
            UserFriendlyError,
        );

        const huge = { type: "image/gif", size: MAX_BANNER_BYTES + 1 } as Blob;
        vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, blob: () => Promise.resolve(huge) }));
        await expect(setCallBanner(client, "!r:t", "https://example.org/huge.gif")).rejects.toBeInstanceOf(
            UserFriendlyError,
        );

        vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 404 }));
        await expect(setCallBanner(client, "!r:t", "https://example.org/missing.gif")).rejects.toBeInstanceOf(
            UserFriendlyError,
        );

        expect(client.sendStateEvent).not.toHaveBeenCalled();
    });
});
