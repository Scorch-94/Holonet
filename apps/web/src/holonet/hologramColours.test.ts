/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { describe, it, expect, vi, beforeEach } from "vitest";
import { type MatrixClient } from "matrix-js-sdk/src/matrix";

import {
    clearHologramColourCache,
    getHologramColour,
    HOLOGRAM_COLOUR_PROFILE_KEY,
    HOLOGRAM_COLOURS,
    hologramColour,
    installHologramBridge,
    type HologramColourBridge,
    setHologramColour,
} from "./hologramColours";

function makeClient(profile: Record<string, Record<string, unknown>> = {}): MatrixClient {
    return {
        getSafeUserId: () => "@me:example.org",
        getExtendedProfile: vi.fn(async (userId: string) => profile[userId] ?? {}),
        setExtendedProfileProperty: vi.fn().mockResolvedValue(undefined),
        deleteExtendedProfileProperty: vi.fn().mockResolvedValue(undefined),
    } as unknown as MatrixClient;
}

describe("hologramColours", () => {
    beforeEach(() => clearHologramColourCache());

    it("has twelve colours with distinct ids", () => {
        expect(HOLOGRAM_COLOURS).toHaveLength(12);
        expect(new Set(HOLOGRAM_COLOURS.map((c) => c.id)).size).toBe(12);
        for (const colour of HOLOGRAM_COLOURS) expect(colour.hex).toMatch(/^#[0-9a-f]{6}$/);
    });

    it("only recognises its own colours", () => {
        expect(hologramColour("red")?.hex).toBe("#ff4a4a");
        expect(hologramColour("#ff0000")).toBeUndefined();
        expect(hologramColour("red; background: url(x)")).toBeUndefined();
        expect(hologramColour(undefined)).toBeUndefined();
    });

    it("reads a colour from the profile and remembers it for a while", async () => {
        const client = makeClient({ "@a:example.org": { [HOLOGRAM_COLOUR_PROFILE_KEY]: "gold" } });
        expect(await getHologramColour(client, "@a:example.org")).toBe("gold");
        expect(await getHologramColour(client, "@a:example.org")).toBe("gold");
        expect(client.getExtendedProfile).toHaveBeenCalledTimes(1);
    });

    it("reads the profile from the server again once the remembered colour is old", async () => {
        vi.useFakeTimers();
        const profile = { "@a:example.org": { [HOLOGRAM_COLOUR_PROFILE_KEY]: "gold" } as Record<string, unknown> };
        const client = makeClient(profile);
        expect(await getHologramColour(client, "@a:example.org")).toBe("gold");
        profile["@a:example.org"][HOLOGRAM_COLOUR_PROFILE_KEY] = "teal";
        vi.advanceTimersByTime(16_000);
        expect(await getHologramColour(client, "@a:example.org")).toBe("teal");
        vi.useRealTimers();
    });

    it("ignores a value that isn't one of the colours", async () => {
        const client = makeClient({ "@a:example.org": { [HOLOGRAM_COLOUR_PROFILE_KEY]: "#123456" } });
        expect(await getHologramColour(client, "@a:example.org")).toBeNull();
    });

    it("falls back to the theme colour when the server doesn't support profile fields", async () => {
        const client = makeClient();
        vi.mocked(client.getExtendedProfile).mockRejectedValue(new Error("unsupported"));
        expect(await getHologramColour(client, "@a:example.org")).toBeNull();
    });

    it("saves and clears your colour, and refreshes open calls", async () => {
        const client = makeClient();
        const refresh = vi.fn();
        const iframe = document.createElement("iframe");
        iframe.src = "https://chat.example/widgets/element-call/#?roomId=!r";
        document.body.appendChild(iframe);
        Object.defineProperty(iframe, "contentWindow", { value: { holonetHologram: { refresh } } });

        await setHologramColour(client, "teal");
        expect(client.setExtendedProfileProperty).toHaveBeenCalledWith(HOLOGRAM_COLOUR_PROFILE_KEY, "teal");
        expect(await getHologramColour(client, "@me:example.org")).toBe("teal");
        expect(refresh).toHaveBeenCalledTimes(1);

        await setHologramColour(client, null);
        expect(client.deleteExtendedProfileProperty).toHaveBeenCalledWith(HOLOGRAM_COLOUR_PROFILE_KEY);
        expect(await getHologramColour(client, "@me:example.org")).toBeNull();
        iframe.remove();
    });

    it("answers the call page with hex colours, and can be taken away", async () => {
        const client = makeClient({
            "@a:example.org": { [HOLOGRAM_COLOUR_PROFILE_KEY]: "pink" },
            "@c:example.org": { [HOLOGRAM_COLOUR_PROFILE_KEY]: "clear" },
        });
        const win = {} as Window & { holonetHologramColours?: HologramColourBridge };
        const remove = installHologramBridge(client, win);
        expect(await win.holonetHologramColours?.colourFor("@a:example.org")).toEqual({ hex: "#ff6bd6", tint: true });
        expect(await win.holonetHologramColours?.colourFor("@b:example.org")).toBeNull();
        expect(await win.holonetHologramColours?.colourFor("@c:example.org")).toEqual({ hex: "#e8f4ff", tint: false });
        remove();
        expect(win.holonetHologramColours).toBeUndefined();
    });
});
