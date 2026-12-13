/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { describe, expect, it, vi } from "vitest";
import { KnownMembership, type MatrixClient, MatrixEvent, Room } from "matrix-js-sdk/src/matrix";

import { SectionFilter } from "./SectionFilter";
import { CHATS_TAG, VOICE_TAG } from "../../section";
import { DefaultTagID } from "../tag";
import { VOICE_ROOM_EVENT_TYPE } from "../../../../holocord/voiceRooms";

function makeRoom(id: string, { voice = false, tags = {} as Room["tags"] } = {}): Room {
    const client = { getUserId: () => "@me:example.org" } as unknown as MatrixClient;
    const room = new Room(id, client, "@me:example.org");
    vi.spyOn(room, "getMyMembership").mockReturnValue(KnownMembership.Join);
    room.tags = tags;
    if (voice) {
        room.currentState.setStateEvents([
            new MatrixEvent({
                type: VOICE_ROOM_EVENT_TYPE,
                state_key: "",
                content: { enabled: true },
                room_id: id,
                sender: "@admin:example.org",
                event_id: `$voice${id}`,
            }),
        ]);
    }
    return room;
}

describe("SectionFilter (Holocord voice rooms)", () => {
    const tags = [DefaultTagID.Invite, DefaultTagID.Favourite, CHATS_TAG, VOICE_TAG, DefaultTagID.LowPriority];

    it("puts voice rooms in the Voice rooms section", () => {
        expect(new SectionFilter(tags).keyFor(makeRoom("!v:example.org", { voice: true }))).toBe(VOICE_TAG);
    });

    it("puts voice rooms there even when the user tagged them", () => {
        const room = makeRoom("!v:example.org", { voice: true, tags: { [DefaultTagID.Favourite]: {} } });
        expect(new SectionFilter(tags).keyFor(room)).toBe(VOICE_TAG);
    });

    it("keeps ordinary rooms in Chats", () => {
        expect(new SectionFilter(tags).keyFor(makeRoom("!t:example.org"))).toBe(CHATS_TAG);
    });

    it("leaves pending invitations in Invites", () => {
        const room = makeRoom("!v:example.org", { voice: true });
        vi.spyOn(room, "getMyMembership").mockReturnValue(KnownMembership.Invite);
        expect(new SectionFilter(tags).keyFor(room)).toBe(DefaultTagID.Invite);
    });

    it("leaves voice rooms in Chats when there is no Voice rooms section", () => {
        const withoutVoice = tags.filter((t) => t !== VOICE_TAG);
        expect(new SectionFilter(withoutVoice).keyFor(makeRoom("!v:example.org", { voice: true }))).toBe(CHATS_TAG);
    });
});
