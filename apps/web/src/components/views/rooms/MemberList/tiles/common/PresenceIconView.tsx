/*
Copyright 2024 New Vector Ltd.

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX } from "react";
import classNames from "classnames";
import { Tooltip } from "@vector-im/compound-web";
import { UnstableValue } from "matrix-js-sdk/src/NamespacedValue";

import { _t } from "../../../../../../languageHandler";
import { PresenceBadge, toPresenceBadgeState } from "../../../../avatars/PresenceBadge";

interface Props {
    className?: string;
    presenceState: string;
}

export const BUSY_PRESENCE_NAME = new UnstableValue("busy", "org.matrix.msc3026.busy");

function getIconForPresenceState(state: string): JSX.Element {
    const badgeState = toPresenceBadgeState(state);
    if (!badgeState) throw new Error(`Presence state "${state}" is unknown.`);
    // Busy keeps its older "dnd" class name.
    const modifier = badgeState === "busy" ? "dnd" : badgeState;
    return <PresenceBadge state={badgeState} size={10} className={`mx_PresenceIconView_${modifier}`} />;
}

function getTooltipText(state: string): string {
    switch (state) {
        case "online":
            return _t("presence|online");
        case "offline":
            return _t("presence|offline");
        case "unavailable":
        case "io.element.unreachable":
            return _t("presence|away");
        case BUSY_PRESENCE_NAME.name:
        case BUSY_PRESENCE_NAME.altName:
            return _t("presence|busy");
        default:
            throw new Error(`Presence state "${state}" is unknown.`);
    }
}

const AvatarPresenceIconView: React.FC<Props> = ({ className, presenceState }) => {
    const names = classNames("mx_PresenceIconView", className);
    return (
        <Tooltip label={getTooltipText(presenceState)} placement="bottom" isTriggerInteractive={false}>
            <div className={names}>{getIconForPresenceState(presenceState)}</div>
        </Tooltip>
    );
};

export default AvatarPresenceIconView;
