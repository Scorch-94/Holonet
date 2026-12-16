/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { describe, it, expect, vi } from "vitest";
import { type MatrixClient, Method, SetPresence } from "matrix-js-sdk/src/matrix";

import {
    getPresenceChoice,
    PRESENCE_CHOICE_EVENT_TYPE,
    type PresenceChoiceContent,
    presenceOverride,
    setPresenceChoice,
    supportsBusyPresence,
} from "./presenceChoice";

function mkClient(content?: PresenceChoiceContent): MatrixClient {
    return {
        getSafeUserId: () => "@me:example.org",
        getAccountData: vi.fn().mockReturnValue(content ? { getContent: () => content } : undefined),
        setAccountData: vi.fn().mockResolvedValue({}),
        setSyncPresence: vi.fn().mockResolvedValue(undefined),
        doesServerSupportUnstableFeature: vi.fn().mockResolvedValue(true),
        http: { authedRequest: vi.fn().mockResolvedValue({}) },
    } as unknown as MatrixClient;
}

describe("getPresenceChoice", () => {
    it("defaults to online and ignores junk", () => {
        expect(getPresenceChoice(null)).toBe("online");
        expect(getPresenceChoice(mkClient())).toBe("online");
        expect(getPresenceChoice(mkClient({ presence: "sleeping" as "online" }))).toBe("online");
        expect(getPresenceChoice(mkClient({ presence: "offline" }))).toBe("offline");
    });
});

describe("presenceOverride", () => {
    it("leaves automatic presence alone", () => {
        expect(presenceOverride(mkClient())).toBeNull();
        expect(presenceOverride(mkClient({ presence: "online" }))).toBeNull();
    });

    it("maps picked statuses to presence values", () => {
        expect(presenceOverride(mkClient({ presence: "unavailable" }))).toBe(SetPresence.Unavailable);
        expect(presenceOverride(mkClient({ presence: "offline" }))).toBe(SetPresence.Offline);
        expect(presenceOverride(mkClient({ presence: "busy" }))).toBe("org.matrix.msc3026.busy");
    });
});

describe("setPresenceChoice", () => {
    it("saves the choice and sends it to the homeserver", async () => {
        const client = mkClient();
        await setPresenceChoice(client, "offline");
        expect(client.setAccountData).toHaveBeenCalledWith(PRESENCE_CHOICE_EVENT_TYPE, { presence: "offline" });
        expect(client.setSyncPresence).toHaveBeenCalledWith(SetPresence.Offline);
        expect(client.http.authedRequest).toHaveBeenCalledWith(
            Method.Put,
            "/presence/%40me%3Aexample.org/status",
            undefined,
            { presence: "offline" },
        );
    });

    it("goes back online when switching to automatic", async () => {
        const client = mkClient({ presence: "busy" });
        await setPresenceChoice(client, "online");
        expect(client.setSyncPresence).toHaveBeenCalledWith(SetPresence.Online);
        expect(client.http.authedRequest).toHaveBeenCalledWith(Method.Put, expect.any(String), undefined, {
            presence: "online",
        });
    });
});

describe("supportsBusyPresence", () => {
    it("asks the homeserver and treats errors as unsupported", async () => {
        const client = mkClient();
        expect(await supportsBusyPresence(client)).toBe(true);
        expect(client.doesServerSupportUnstableFeature).toHaveBeenCalledWith("org.matrix.msc3026.busy_presence");
        vi.mocked(client.doesServerSupportUnstableFeature).mockRejectedValue(new Error("no"));
        expect(await supportsBusyPresence(client)).toBe(false);
    });
});
