/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { describe, it, expect, vi } from "vitest";
import { type MatrixClient } from "matrix-js-sdk/src/matrix";

import { clearOwnCustomStatus, getOwnCustomStatus } from "./customStatus";

function mkClient(profile: Record<string, unknown>): MatrixClient {
    return {
        getSafeUserId: () => "@me:example.org",
        getExtendedProfile: vi.fn().mockResolvedValue(profile),
        deleteExtendedProfileProperty: vi.fn().mockResolvedValue(undefined),
    } as unknown as MatrixClient;
}

describe("getOwnCustomStatus", () => {
    it("reads the status you set", async () => {
        const status = { emoji: "⚔️", text: "raiding until 9" };
        expect(await getOwnCustomStatus(mkClient({ "org.matrix.msc4426.status": status }))).toEqual(status);
    });

    it("ignores the automatic call status and junk", async () => {
        expect(await getOwnCustomStatus(mkClient({}))).toBeUndefined();
        expect(
            await getOwnCustomStatus(mkClient({ "org.matrix.msc4426.call": { call_joined_ts: 1 } })),
        ).toBeUndefined();
        for (const junk of [null, "hi", { emoji: "⚔️" }, { emoji: 1, text: "x" }, { emoji: "⚔️", text: "" }]) {
            expect(await getOwnCustomStatus(mkClient({ "org.matrix.msc4426.status": junk }))).toBeUndefined();
        }
    });
});

describe("clearOwnCustomStatus", () => {
    it("removes only the status you set", async () => {
        const client = mkClient({});
        await clearOwnCustomStatus(client);
        expect(client.deleteExtendedProfileProperty).toHaveBeenCalledExactlyOnceWith("org.matrix.msc4426.status");
    });
});
