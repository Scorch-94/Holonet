/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { describe, it, expect, afterEach, vi } from "vitest";
import { type MatrixClient, type RoomMember } from "matrix-js-sdk/src/matrix";

import SettingsStore from "../settings/SettingsStore";
import { getCallParticipants } from "./callParticipants";

vi.mock("../customisations/Media", () => ({
    mediaFromMxc: (mxc: string) => ({
        getThumbnailOfSourceHttp: () => `https://media.example/${mxc.replace("mxc://", "")}`,
    }),
}));

/** Builds a room member stub. */
function mkMember(userId: string, name: string, mxc?: string): RoomMember {
    return { userId, name, getMxcAvatarUrl: () => mxc } as unknown as RoomMember;
}

const client = {} as MatrixClient;

describe("getCallParticipants", () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it("returns undefined when nobody is in the call", () => {
        expect(getCallParticipants(undefined, client)).toBeUndefined();
        expect(getCallParticipants(new Map(), client)).toBeUndefined();
    });

    it("lists participants sorted by name, with avatar thumbnails", () => {
        vi.spyOn(SettingsStore, "getValue").mockReturnValue(false);
        const participants = new Map([
            [mkMember("@teeps:trevors.cloud", "Teeps"), new Set(["DEVICE1"])],
            [mkMember("@scorch:trevors.cloud", "scorch", "mxc://trevors.cloud/abc"), new Set(["DEVICE2"])],
        ]);

        expect(getCallParticipants(participants, client)).toEqual([
            { id: "@scorch:trevors.cloud", name: "scorch", avatarUrl: "https://media.example/trevors.cloud/abc" },
            { id: "@teeps:trevors.cloud", name: "Teeps", avatarUrl: undefined },
        ]);
    });

    it("skips avatar images in low bandwidth mode and falls back to the user ID for a missing name", () => {
        vi.spyOn(SettingsStore, "getValue").mockReturnValue(true);
        const participants = new Map([[mkMember("@x:trevors.cloud", "", "mxc://trevors.cloud/x"), new Set(["D"])]]);

        expect(getCallParticipants(participants, client)).toEqual([
            { id: "@x:trevors.cloud", name: "@x:trevors.cloud", avatarUrl: undefined },
        ]);
    });
});
