/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { describe, it, expect, vi } from "vitest";
import { type MatrixClient } from "matrix-js-sdk/src/matrix";

import { favouritesIn, setSoundFavourite, SOUND_FAVOURITES_EVENT_TYPE, type SoundFavourites } from "./soundFavourites";

function mkClient(content?: SoundFavourites): MatrixClient {
    return {
        getAccountData: vi.fn().mockReturnValue(content ? { getContent: () => content } : undefined),
        setAccountData: vi.fn().mockResolvedValue({}),
    } as unknown as MatrixClient;
}

describe("favouritesIn", () => {
    it("reads a room's starred sounds and ignores junk", () => {
        expect(favouritesIn(undefined, "!a")).toEqual([]);
        expect(favouritesIn({ rooms: { "!a": ["horn"] } }, "!a")).toEqual(["horn"]);
        expect(favouritesIn({ rooms: { "!a": "horn" as unknown as string[] } }, "!a")).toEqual([]);
        expect(favouritesIn({ rooms: { "!a": ["horn", 5 as unknown as string] } }, "!a")).toEqual(["horn"]);
    });
});

describe("setSoundFavourite", () => {
    it("stars a sound without touching other rooms", async () => {
        const client = mkClient({ rooms: { "!b": ["quack"] } });
        await setSoundFavourite(client, "!a", "horn", true);
        expect(client.setAccountData).toHaveBeenCalledWith(SOUND_FAVOURITES_EVENT_TYPE, {
            rooms: { "!a": ["horn"], "!b": ["quack"] },
        });
    });

    it("unstars a sound and drops empty rooms", async () => {
        const client = mkClient({ rooms: { "!a": ["horn"] } });
        await setSoundFavourite(client, "!a", "horn", false);
        expect(client.setAccountData).toHaveBeenCalledWith(SOUND_FAVOURITES_EVENT_TYPE, { rooms: {} });
    });

    it("doesn't star a sound twice", async () => {
        const client = mkClient({ rooms: { "!a": ["horn"] } });
        await setSoundFavourite(client, "!a", "horn", true);
        expect(client.setAccountData).toHaveBeenCalledWith(SOUND_FAVOURITES_EVENT_TYPE, { rooms: { "!a": ["horn"] } });
    });
});
