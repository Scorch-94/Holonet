/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { type MatrixClient } from "matrix-js-sdk/src/matrix";

import {
    AVATAR_STYLE_PROFILE_KEY,
    type AvatarStyle,
    type AvatarStyleBridge,
    avatarStyleSheet,
    clearAvatarStyleCache,
    DEFAULT_FRAMING,
    framingDeclarations,
    framingFor,
    getAvatarStyle,
    installAvatarStyleBridge,
    pictureKey,
    readAvatarStyle,
    readFraming,
    setAvatarFraming,
    setAvatarShape,
    shapeDeclarations,
    startAvatarStyles,
} from "./avatarStyle";

const ME = "@me:example.org";

function makeClient(profile: Record<string, unknown> = {}, avatars: Record<string, string> = {}): MatrixClient {
    return {
        getSafeUserId: () => ME,
        getExtendedProfile: vi.fn(async (userId: string) =>
            userId in profile ? { displayname: "Someone", [AVATAR_STYLE_PROFILE_KEY]: profile[userId] } : {},
        ),
        getExtendedProfileProperty: vi.fn(async () => {
            throw new Error("Answers from a stale cache; shouldn't be used");
        }),
        setExtendedProfileProperty: vi.fn(async (key: string, value: unknown) => {
            profile[ME] = value;
        }),
        deleteExtendedProfileProperty: vi.fn(async () => {
            delete profile[ME];
        }),
        getUser: (userId: string) => (avatars[userId] ? { avatarUrl: avatars[userId] } : null),
    } as unknown as MatrixClient;
}

const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

describe("avatarStyle", () => {
    beforeEach(() => clearAvatarStyleCache());

    describe("reading profiles", () => {
        it("only accepts its own shapes", () => {
            expect(readAvatarStyle({ shape: "hexagon" }).shape).toBe("hexagon");
            expect(readAvatarStyle({ shape: "star" }).shape).toBe("circle");
            expect(readAvatarStyle("hexagon").shape).toBe("circle");
            expect(readAvatarStyle(undefined)).toEqual({ shape: "circle", framing: {} });
        });

        it("checks and clamps framing", () => {
            expect(readFraming({ x: 150, y: -5, zoom: 9 })).toEqual({ x: 100, y: 0, zoom: 3 });
            expect(readFraming({ x: "50", y: 50, zoom: 1 })).toBeUndefined();
            expect(readFraming({ x: 50, y: NaN, zoom: 1 })).toBeUndefined();
            expect(readFraming(null)).toBeUndefined();
            const style = readAvatarStyle({ framing: { "a.org/x": { x: 10, y: 20, zoom: 2 }, "b.org/y": "nope" } });
            expect(style.framing).toEqual({ "a.org/x": { x: 10, y: 20, zoom: 2 } });
        });

        it("finds a picture's key in mxc URIs and media URLs", () => {
            expect(pictureKey("mxc://example.org/abc123")).toBe("example.org/abc123");
            expect(pictureKey("https://hs/_matrix/client/v1/media/thumbnail/example.org/abc123?width=64")).toBe(
                "example.org/abc123",
            );
            expect(pictureKey("https://hs/_matrix/media/v3/download/example.org/abc123")).toBe("example.org/abc123");
            expect(pictureKey("data:image/png;base64,xyz")).toBeUndefined();
            expect(pictureKey('mxc://example.org/a"b')).toBeUndefined();
            expect(pictureKey(null)).toBeUndefined();
        });

        it("gives each picture its own framing", () => {
            const style: AvatarStyle = { shape: "circle", framing: { "a.org/one": { x: 10, y: 20, zoom: 2 } } };
            expect(framingFor(style, "mxc://a.org/one")).toEqual({ x: 10, y: 20, zoom: 2 });
            expect(framingFor(style, "mxc://a.org/two")).toEqual(DEFAULT_FRAMING);
        });
    });

    describe("looking up and saving", () => {
        it("reads a style once and shares lookups for the same person", async () => {
            const client = makeClient({ "@a:example.org": { shape: "diamond" } });
            const [one, two] = await Promise.all([
                getAvatarStyle(client, "@a:example.org"),
                getAvatarStyle(client, "@a:example.org"),
            ]);
            expect(one.shape).toBe("diamond");
            expect(two.shape).toBe("diamond");
            expect(await getAvatarStyle(client, "@a:example.org")).toBe(one);
            expect(client.getExtendedProfile).toHaveBeenCalledTimes(1);
        });

        it("treats a missing field as a plain circle", async () => {
            expect(await getAvatarStyle(makeClient(), "@a:example.org")).toEqual({ shape: "circle", framing: {} });
        });

        it("sees a change made elsewhere once the cached answer is old", async () => {
            const profile: Record<string, unknown> = { "@a:example.org": { shape: "square" } };
            const client = makeClient(profile);
            expect((await getAvatarStyle(client, "@a:example.org")).shape).toBe("square");
            profile["@a:example.org"] = { shape: "hexagon" };
            expect((await getAvatarStyle(client, "@a:example.org", true)).shape).toBe("hexagon");
        });

        it("saves your shape without losing your framing", async () => {
            const profile: Record<string, unknown> = { [ME]: { framing: { "a.org/one": { x: 1, y: 2, zoom: 2 } } } };
            const client = makeClient(profile);
            await setAvatarShape(client, "hexagon");
            expect(client.setExtendedProfileProperty).toHaveBeenCalledWith(AVATAR_STYLE_PROFILE_KEY, {
                shape: "hexagon",
                framing: { "a.org/one": { x: 1, y: 2, zoom: 2 } },
            });
            expect((await getAvatarStyle(client, ME)).shape).toBe("hexagon");
        });

        it("removes the field when there's nothing left to save", async () => {
            const client = makeClient({ [ME]: { shape: "square" } });
            await setAvatarShape(client, "circle");
            expect(client.deleteExtendedProfileProperty).toHaveBeenCalledWith(AVATAR_STYLE_PROFILE_KEY);
        });

        it("saves framing per picture and drops pictures no longer used", async () => {
            const client = makeClient({
                [ME]: {
                    shape: "square",
                    framing: { "a.org/old": { x: 1, y: 1, zoom: 2 }, "a.org/kept": { x: 5, y: 5, zoom: 1.5 } },
                },
            });
            await setAvatarFraming(client, "mxc://a.org/new", { x: 30, y: 40, zoom: 1.2 }, ["mxc://a.org/kept"]);
            expect(client.setExtendedProfileProperty).toHaveBeenLastCalledWith(AVATAR_STYLE_PROFILE_KEY, {
                shape: "square",
                framing: { "a.org/kept": { x: 5, y: 5, zoom: 1.5 }, "a.org/new": { x: 30, y: 40, zoom: 1.2 } },
            });

            // Back to the default framing: the entry goes.
            await setAvatarFraming(client, "mxc://a.org/new", DEFAULT_FRAMING, ["mxc://a.org/kept"]);
            expect(client.setExtendedProfileProperty).toHaveBeenLastCalledWith(AVATAR_STYLE_PROFILE_KEY, {
                shape: "square",
                framing: { "a.org/kept": { x: 5, y: 5, zoom: 1.5 } },
            });
        });

        it("won't frame a picture that isn't on the server", async () => {
            await expect(setAvatarFraming(makeClient(), "data:x", DEFAULT_FRAMING, [])).rejects.toThrow();
        });
    });

    describe("CSS", () => {
        it("draws the four shapes", () => {
            expect(shapeDeclarations("circle")).toBe("");
            expect(shapeDeclarations("square")).toContain("12%");
            expect(shapeDeclarations("diamond")).toContain("polygon(50% 0, 100% 50%, 50% 100%, 0 50%)");
            expect(shapeDeclarations("hexagon")).toContain("93.3% 25%");
            expect(framingDeclarations(DEFAULT_FRAMING)).toBe("");
            expect(framingDeclarations({ x: 20, y: 30, zoom: 2 })).toBe(
                "object-position: 20% 30%; transform: scale(2); transform-origin: 20% 30%;",
            );
        });

        it("writes rules for each person's shape and framed pictures", () => {
            const css = avatarStyleSheet(
                new Map<string, AvatarStyle>([
                    ["@a:example.org", { shape: "hexagon", framing: { "a.org/one": { x: 20, y: 30, zoom: 2 } } }],
                    ["@b:example.org", { shape: "circle", framing: {} }],
                ]),
            );
            expect(css).toContain('[data-holonet-user="@a:example.org"]');
            expect(css).toContain('[aria-label="@a:example.org"]');
            expect(css).toContain('img[src*="/a.org/one"] { object-position: 20% 30%;');
            expect(css).not.toContain("@b:example.org");
        });

        it("keeps odd user IDs inside their quotes", () => {
            const css = avatarStyleSheet(new Map([['@a"]{}:example.org', { shape: "square", framing: {} }]]));
            expect(css).toContain('"@a\\"]{}:example.org"');
        });
    });

    describe("startAvatarStyles", () => {
        let stop: (() => void) | undefined;
        afterEach(() => {
            stop?.();
            stop = undefined;
            document.body.innerHTML = "";
        });

        it("styles avatars on the page, and new ones as they appear", async () => {
            const client = makeClient({
                "@a:example.org": { shape: "diamond" },
                "@b:example.org": { shape: "square" },
            });
            document.body.innerHTML = '<span data-holonet-user="@a:example.org"></span>';
            stop = startAvatarStyles(client);
            await flush();
            const sheet = document.getElementById("holonet-avatar-styles")!;
            expect(sheet.textContent).toContain("@a:example.org");

            const avatar = document.createElement("span");
            avatar.setAttribute("data-type", "round");
            avatar.setAttribute("aria-label", "@b:example.org");
            document.body.appendChild(avatar);
            await flush();
            await flush();
            expect(sheet.textContent).toContain('[aria-label="@b:example.org"]');
        });

        it("restyles your avatars as soon as you change your shape", async () => {
            const client = makeClient();
            stop = startAvatarStyles(client);
            await flush();
            const sheet = document.getElementById("holonet-avatar-styles")!;
            expect(sheet.textContent).toBe("");
            await setAvatarShape(client, "hexagon");
            await flush();
            expect(sheet.textContent).toContain(ME);
        });

        it("takes everything away when stopped", async () => {
            stop = startAvatarStyles(makeClient());
            expect((window as { holonetAvatarStyles?: unknown }).holonetAvatarStyles).toBeDefined();
            stop();
            stop = undefined;
            expect(document.getElementById("holonet-avatar-styles")).toBeNull();
            expect((window as { holonetAvatarStyles?: unknown }).holonetAvatarStyles).toBeUndefined();
        });
    });

    it("tells calls how to draw someone's avatar, framed as their current picture", async () => {
        const client = makeClient(
            { "@a:example.org": { shape: "hexagon", framing: { "a.org/now": { x: 20, y: 30, zoom: 2 } } } },
            { "@a:example.org": "mxc://a.org/now" },
        );
        const win = {} as Window & { holonetAvatarStyles?: AvatarStyleBridge };
        const remove = installAvatarStyleBridge(client, win);
        const css = await win.holonetAvatarStyles!.cssFor("@a:example.org");
        expect(css.avatar).toBe(shapeDeclarations("hexagon"));
        expect(css.image).toContain("scale(2)");
        expect(await win.holonetAvatarStyles!.cssFor("@nobody:example.org")).toEqual({ avatar: "", image: "" });
        remove();
        expect(win.holonetAvatarStyles).toBeUndefined();
    });
});
