/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { describe, expect, it } from "vitest";

import { getPresenceGroup, groupByPresence, isMemberListHeading } from "./memberGroups";

describe("getPresenceGroup", () => {
    it.each([
        ["online", "online"],
        ["org.matrix.msc3026.busy", "online"],
        ["unavailable", "away"],
        ["io.element.unreachable", "away"],
        ["offline", "offline"],
        [undefined, "offline"],
        ["something-else", "offline"],
    ])("puts %s in %s", (presence, group) => {
        expect(getPresenceGroup(presence)).toBe(group);
    });
});

describe("groupByPresence", () => {
    const members = [
        { id: "a", presence: "offline" },
        { id: "b", presence: "online" },
        { id: "c", presence: "unavailable" },
        { id: "d", presence: "online" },
        { id: "e", presence: undefined },
    ];

    it("groups members under Online, Away and Offline headings, keeping their order", () => {
        expect(groupByPresence(members, (m) => m.presence, true)).toEqual([
            { heading: "online", count: 2 },
            members[1],
            members[3],
            { heading: "away", count: 1 },
            members[2],
            { heading: "offline", count: 2 },
            members[0],
            members[4],
        ]);
    });

    it("leaves out empty groups", () => {
        expect(groupByPresence([members[1]], (m) => m.presence, true)).toEqual([
            { heading: "online", count: 1 },
            members[1],
        ]);
    });

    it("uses a single Members heading without presence", () => {
        expect(groupByPresence(members, (m) => m.presence, false)).toEqual([
            { heading: "members", count: 5 },
            ...members,
        ]);
    });

    it("returns nothing for no members", () => {
        expect(groupByPresence([], () => "online", true)).toEqual([]);
    });
});

describe("isMemberListHeading", () => {
    it("tells headings from members", () => {
        expect(isMemberListHeading({ heading: "online", count: 1 })).toBe(true);
        expect(isMemberListHeading({ member: {} })).toBe(false);
        expect(isMemberListHeading("SEPARATOR")).toBe(false);
    });
});
