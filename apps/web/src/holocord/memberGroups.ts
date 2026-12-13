/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { toPresenceBadgeState } from "../components/views/avatars/PresenceBadge";

/** The groups Holocord's member list is split into, in display order. */
export type MemberGroup = "online" | "away" | "offline" | "members" | "invited";

/** A heading row in the member list, naming a group and how many people are in it. */
export interface MemberListHeading {
    heading: MemberGroup;
    count: number;
}

/**
 * Which presence group a member belongs to. Busy (do not disturb) counts as online because the person is
 * there, and an unknown presence counts as offline.
 * @param presence - The member's presence state.
 */
export function getPresenceGroup(presence: string | null | undefined): "online" | "away" | "offline" {
    switch (toPresenceBadgeState(presence)) {
        case "online":
        case "busy":
            return "online";
        case "unavailable":
            return "away";
        default:
            return "offline";
    }
}

/**
 * Splits the joined members into Online, Away and Offline groups, each led by a heading and keeping the
 * order the members came in. Empty groups are left out. Without presence, all the joined members go
 * under one Members heading.
 * @param members - The joined members, already sorted.
 * @param getPresence - Reads a member's presence state.
 * @param isPresenceEnabled - Whether the server shares presence.
 * @returns Headings and members, in display order.
 */
export function groupByPresence<T>(
    members: T[],
    getPresence: (member: T) => string | null | undefined,
    isPresenceEnabled: boolean,
): Array<T | MemberListHeading> {
    if (members.length === 0) return [];
    if (!isPresenceEnabled) return [{ heading: "members", count: members.length }, ...members];

    const groups: Record<"online" | "away" | "offline", T[]> = { online: [], away: [], offline: [] };
    for (const member of members) groups[getPresenceGroup(getPresence(member))].push(member);

    const result: Array<T | MemberListHeading> = [];
    for (const group of ["online", "away", "offline"] as const) {
        if (groups[group].length === 0) continue;
        result.push({ heading: group, count: groups[group].length }, ...groups[group]);
    }
    return result;
}

/** Whether a member list item is a heading. */
export function isMemberListHeading(item: unknown): item is MemberListHeading {
    return typeof item === "object" && item !== null && "heading" in item;
}
