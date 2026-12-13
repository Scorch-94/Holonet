/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useCallback, useSyncExternalStore } from "react";
import classNames from "classnames";
import { IconButton, Tooltip } from "@vector-im/compound-web";
import {
    EndCallIcon,
    HeadphonesOffSolidIcon,
    HeadphonesSolidIcon,
    MicOffSolidIcon,
    MicOnSolidIcon,
    SettingsSolidIcon,
} from "@vector-im/compound-design-tokens/assets/web/icons";
import { UserEvent } from "matrix-js-sdk/src/matrix";

import { _t } from "../../../../languageHandler";
import { useMatrixClientContext } from "../../../../contexts/MatrixClientContext";
import { useEventEmitterState } from "../../../../hooks/useEventEmitter";
import { OwnProfileStore } from "../../../../stores/OwnProfileStore";
import { UPDATE_EVENT } from "../../../../stores/AsyncStore";
import BaseAvatar from "../../avatars/BaseAvatar";
import { PresenceBadge, toPresenceBadgeState } from "../../avatars/PresenceBadge";
import { VoiceControls, VoiceControlsEvent } from "../../../../holocord/voiceControls";
import { CallStore } from "../../../../stores/CallStore";
import defaultDispatcher from "../../../../dispatcher/dispatcher";
import { Action } from "../../../../dispatcher/actions";

/** Re-renders when the mute, deafen or call state changes. */
function useVoiceControls(controls: VoiceControls): { muted: boolean; deafened: boolean; inCall: boolean } {
    const subscribe = useCallback(
        (onChange: () => void) => {
            controls.on(VoiceControlsEvent.Change, onChange);
            return () => {
                controls.off(VoiceControlsEvent.Change, onChange);
            };
        },
        [controls],
    );
    const snapshot = useSyncExternalStore(
        subscribe,
        () => `${controls.microphoneOff}|${controls.deafened}|${controls.inCall}`,
    );
    const [muted, deafened, inCall] = snapshot.split("|").map((v) => v === "true");
    return { muted, deafened, inCall };
}

/**
 * Holocord: the bar at the bottom of the room list with your avatar, name and presence, plus buttons
 * to mute, deafen and open settings. While you're in a call it also says which room you're connected
 * to, with a button to leave.
 */
export function HolocordStatusBar(): JSX.Element {
    const client = useMatrixClientContext();
    const userId = client.getSafeUserId();
    const controls = VoiceControls.instance;
    const { muted, deafened, inCall } = useVoiceControls(controls);

    const displayName = useEventEmitterState(
        OwnProfileStore.instance,
        UPDATE_EVENT,
        () => OwnProfileStore.instance.displayName || userId,
    );
    const avatarUrl = useEventEmitterState(
        OwnProfileStore.instance,
        UPDATE_EVENT,
        () => OwnProfileStore.instance.getHttpAvatarUrl(64) ?? undefined,
    );
    const user = client.getUser(userId) ?? undefined;
    const presence = toPresenceBadgeState(useEventEmitterState(user, UserEvent.Presence, () => user?.presence));

    const connectedRoom = inCall ? client.getRoom([...CallStore.instance.connectedCalls][0]?.roomId)?.name : undefined;

    const presenceLabel = presence ? _t(`holocord_status_bar|${presence === "unavailable" ? "away" : presence}`) : "";
    const muteLabel = muted ? _t("holocord_status_bar|unmute") : _t("holocord_status_bar|mute");
    const deafenLabel = deafened ? _t("holocord_status_bar|undeafen") : _t("holocord_status_bar|deafen");

    return (
        <div className="mx_HolocordStatusBar" role="region" aria-label={_t("holocord_status_bar|label")}>
            {inCall && (
                <div className="mx_HolocordStatusBar_voice">
                    <div className="mx_HolocordStatusBar_voiceText">
                        <span className="mx_HolocordStatusBar_voiceTitle">
                            {_t("holocord_status_bar|voice_connected")}
                        </span>
                        <span className="mx_HolocordStatusBar_voiceRoom">{connectedRoom}</span>
                    </div>
                    <Tooltip label={_t("holocord_status_bar|disconnect")}>
                        <IconButton
                            size="32px"
                            destructive
                            onClick={() => void controls.disconnect()}
                            aria-label={_t("holocord_status_bar|disconnect")}
                        >
                            <EndCallIcon />
                        </IconButton>
                    </Tooltip>
                </div>
            )}
            <div className="mx_HolocordStatusBar_user">
                <div className="mx_HolocordStatusBar_avatar">
                    <BaseAvatar name={displayName} idName={userId} url={avatarUrl} size="32px" />
                    {presence && <PresenceBadge state={presence} size={12} className="mx_HolocordStatusBar_presence" />}
                </div>
                <div className="mx_HolocordStatusBar_names">
                    <span className="mx_HolocordStatusBar_name" title={userId}>
                        {displayName}
                    </span>
                    <span className="mx_HolocordStatusBar_presenceText">{presenceLabel}</span>
                </div>
                <div className="mx_HolocordStatusBar_buttons">
                    <Tooltip label={muteLabel}>
                        <IconButton
                            size="32px"
                            className={classNames({ mx_HolocordStatusBar_off: muted })}
                            onClick={() => controls.toggleMute()}
                            aria-label={muteLabel}
                            aria-pressed={muted}
                        >
                            {muted ? <MicOffSolidIcon /> : <MicOnSolidIcon />}
                        </IconButton>
                    </Tooltip>
                    <Tooltip label={deafenLabel}>
                        <IconButton
                            size="32px"
                            className={classNames({ mx_HolocordStatusBar_off: deafened })}
                            onClick={() => controls.toggleDeafen()}
                            aria-label={deafenLabel}
                            aria-pressed={deafened}
                        >
                            {deafened ? <HeadphonesOffSolidIcon /> : <HeadphonesSolidIcon />}
                        </IconButton>
                    </Tooltip>
                    <Tooltip label={_t("holocord_status_bar|settings")}>
                        <IconButton
                            size="32px"
                            onClick={() => defaultDispatcher.dispatch({ action: Action.ViewUserSettings })}
                            aria-label={_t("holocord_status_bar|settings")}
                        >
                            <SettingsSolidIcon />
                        </IconButton>
                    </Tooltip>
                </div>
            </div>
        </div>
    );
}
