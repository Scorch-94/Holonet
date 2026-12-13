/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX } from "react";

import { _t } from "../../../../languageHandler";
import { type MemberListHeading } from "../../../../holocord/memberGroups";

/**
 * Holocord: a heading in the member list naming a group (Online, Away, Offline, Invited) and how many
 * people are in it.
 */
export function MemberListHeadingView({ heading }: Readonly<{ heading: MemberListHeading }>): JSX.Element {
    const { count } = heading;
    let label: string;
    switch (heading.heading) {
        case "online":
            label = _t("member_list|heading|online", { count });
            break;
        case "away":
            label = _t("member_list|heading|away", { count });
            break;
        case "offline":
            label = _t("member_list|heading|offline", { count });
            break;
        case "invited":
            label = _t("member_list|heading|invited", { count });
            break;
        default:
            label = _t("member_list|heading|members", { count });
    }
    return (
        <div
            className="mx_MemberListHeadingView"
            role="presentation"
            data-testid={`member-list-heading-${heading.heading}`}
        >
            {label}
        </div>
    );
}
