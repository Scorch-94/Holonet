/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import classNames from "classnames";
import { IconButton, Tooltip } from "@vector-im/compound-web";
import { StatusTextView } from "@element-hq/web-shared-components";
import {
    EndCallIcon,
    HeadphonesOffSolidIcon,
    HeadphonesSolidIcon,
    MicOffSolidIcon,
    MicOnSolidIcon,
} from "@vector-im/compound-design-tokens/assets/web/icons";
import { UserEvent } from "matrix-js-sdk/src/matrix";
import { logger } from "matrix-js-sdk/src/logger";

import { _t } from "../../../../languageHandler";
import { useMatrixClientContext } from "../../../../contexts/MatrixClientContext";
import { useEventEmitterState } from "../../../../hooks/useEventEmitter";
import { OwnProfileStore } from "../../../../stores/OwnProfileStore";
import { UPDATE_EVENT } from "../../../../stores/AsyncStore";
import BaseAvatar from "../../avatars/BaseAvatar";
import { PresenceBadge, toPresenceBadgeState } from "../../avatars/PresenceBadge";
import { VoiceControls, VoiceControlsEvent } from "../../../../holonet/voiceControls";
import { CallStore } from "../../../../stores/CallStore";
import ContextMenu, { alwaysAboveRightOf, ChevronFace } from "../../../structures/ContextMenu";
import { HolonetSoundboardPanel } from "./HolonetSoundboardPanel";
import { HolonetSoundboardIcon } from "./HolonetSoundboardIcon";
import { HolonetPresenceMenu, presenceChoiceLabel } from "./HolonetPresenceMenu";
import { useSettingValue } from "../../../../hooks/useSettings";
import { useAccountData } from "../../../../hooks/useAccountData";
import {
    getPresenceChoice,
    PRESENCE_CHOICE_EVENT_TYPE,
    type PresenceChoiceContent,
} from "../../../../holonet/presenceChoice";
import AccessibleButton from "../../elements/AccessibleButton";
import {
    getHologramColour,
    type HologramColourId,
    installHologramBridge,
    setHologramColour,
} from "../../../../holonet/hologramColours";
import { installCallReactionsBridge } from "../../../../holonet/callReactions";
import { installWatchBridge } from "../../../../holonet/watchTogetherBridge";
import { HolonetHologramColourMenu, hologramColourLabel } from "./HolonetHologramColourMenu";
import { HolonetHologramIcon } from "./HolonetHologramIcon";
import Modal from "../../../../Modal";
import ErrorDialog from "../../dialogs/ErrorDialog";

/** Re-renders when the mute, deafen or call state changes. */
function useVoiceControls(controls: VoiceControls): {
    muted: boolean;
    deafened: boolean;
    inCall: boolean;
    pushToTalk: boolean;
    talking: boolean;
} {
    const subscribe = useCallback(
        (onChange: () => void) => {
            controls.on(VoiceControlsEvent.Change, onChange);
            return () => {
                controls.off(VoiceControlsEvent.Change, onChange);
            };
        },
        [controls],
    );
    const snapshot = useSyncExternalStore(subscribe, () =>
        [controls.microphoneOff, controls.deafened, controls.inCall, controls.pushToTalk, controls.talking].join("|"),
    );
    const [muted, deafened, inCall, pushToTalk, talking] = snapshot.split("|").map((v) => v === "true");
    return { muted, deafened, inCall, pushToTalk, talking };
}

/**
 * Holonet: the bar at the bottom of the room list with your avatar, name and presence, plus buttons
 * to mute, deafen and open the soundboard. A custom status takes the place of the presence text; the badge on your
 * avatar still shows the presence. Clicking your name lets you pick your status, write a custom one or edit your profile.
 * (Settings is the gear at the bottom of the space bar.) While you're in a call it also says which room you're connected
 * to, with a button to pick the colour of your hologram in calls and a button to leave.
 */
export function HolonetStatusBar(): JSX.Element {
    const client = useMatrixClientContext();
    const userId = client.getSafeUserId();
    const controls = VoiceControls.instance;
    const { muted, deafened, inCall, pushToTalk, talking } = useVoiceControls(controls);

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
    const customStatus = useEventEmitterState(
        OwnProfileStore.instance,
        UPDATE_EVENT,
        () => OwnProfileStore.instance.userStatus,
    );
    const user = client.getUser(userId) ?? undefined;
    const livePresence = toPresenceBadgeState(useEventEmitterState(user, UserEvent.Presence, () => user?.presence));
    // A status you picked shows straight away; automatic shows what the homeserver says
    useAccountData<PresenceChoiceContent>(client, PRESENCE_CHOICE_EVENT_TYPE);
    const choice = getPresenceChoice(client);
    const presence = choice === "online" ? livePresence : choice;

    const callRoomId = inCall ? [...CallStore.instance.connectedCalls][0]?.roomId : undefined;
    const connectedRoom = callRoomId ? client.getRoom(callRoomId)?.name : undefined;

    // The shared soundboard opens above the bar; its sounds play into the call you're in
    const barRef = useRef<HTMLDivElement>(null);
    const [soundboardOpen, setSoundboardOpen] = useState(false);
    const toggleSoundboard = (): void => setSoundboardOpen((open) => !open);
    const soundboardLabel = _t("holonet_status_bar|soundboard");

    // Holograms in calls: let the call look up everyone's colour, and pick your own from the voice row
    useEffect(() => installHologramBridge(client), [client]);
    // Sound emojis in the call's reaction menu, and other people's floating up over the call
    useEffect(() => installCallReactionsBridge(client), [client]);
    // YouTube videos played for everyone in the call
    useEffect(() => installWatchBridge(client), [client]);
    const hologramRef = useRef<HTMLDivElement>(null);
    const [hologramMenuOpen, setHologramMenuOpen] = useState(false);
    const [ownHologram, setOwnHologram] = useState<HologramColourId | null>(null);
    useEffect(() => {
        if (!inCall) return;
        let cancelled = false;
        void getHologramColour(client, userId).then((id) => {
            if (!cancelled) setOwnHologram(id);
        });
        return () => {
            cancelled = true;
        };
    }, [client, userId, inCall]);
    const pickHologram = (id: HologramColourId | null): void => {
        const previous = ownHologram;
        setOwnHologram(id);
        setHologramColour(client, id).catch((e) => {
            logger.error("Failed to save hologram colour", e);
            setOwnHologram(previous);
            Modal.createDialog(ErrorDialog, {
                title: _t("holonet_hologram|error_title"),
                description: _t("holonet_hologram|error_description"),
            });
        });
    };
    const hologramLabel = _t("holonet_hologram|button", { colour: hologramColourLabel(ownHologram) });

    const userRef = useRef<HTMLDivElement>(null);
    const [presenceMenuOpen, setPresenceMenuOpen] = useState(false);

    let presenceLabel = "";
    if (choice !== "online") presenceLabel = presenceChoiceLabel(choice);
    else if (presence) presenceLabel = _t(`holonet_status_bar|${presence === "unavailable" ? "away" : presence}`);
    // With push-to-talk on, the voice row says which key to hold and whether people can hear you
    const pushToTalkKey = useSettingValue("Holonet.callHotkeys").pushToTalk?.label;
    let voiceTitle = _t("holonet_status_bar|voice_connected");
    if (talking) voiceTitle = _t("holonet_status_bar|talking");
    else if (pushToTalk && !muted && pushToTalkKey) {
        voiceTitle = _t("holonet_status_bar|push_to_talk_hold", { key: pushToTalkKey });
    }
    const muteLabel = muted ? _t("holonet_status_bar|unmute") : _t("holonet_status_bar|mute");
    const deafenLabel = deafened ? _t("holonet_status_bar|undeafen") : _t("holonet_status_bar|deafen");

    return (
        <div className="mx_HolonetStatusBar" role="region" aria-label={_t("holonet_status_bar|label")} ref={barRef}>
            {inCall && (
                <div className="mx_HolonetStatusBar_voice">
                    <div className="mx_HolonetStatusBar_voiceText">
                        <span className="mx_HolonetStatusBar_voiceTitle">{voiceTitle}</span>
                        <span className="mx_HolonetStatusBar_voiceRoom">{connectedRoom}</span>
                    </div>
                    <div ref={hologramRef}>
                        <Tooltip label={hologramLabel}>
                            <IconButton
                                size="32px"
                                onClick={() => setHologramMenuOpen((open) => !open)}
                                aria-label={hologramLabel}
                                aria-haspopup="menu"
                                aria-expanded={hologramMenuOpen}
                            >
                                <HolonetHologramIcon colour={ownHologram} />
                            </IconButton>
                        </Tooltip>
                    </div>
                    <Tooltip label={_t("holonet_status_bar|disconnect")}>
                        <IconButton
                            size="32px"
                            destructive
                            onClick={() => void controls.disconnect()}
                            aria-label={_t("holonet_status_bar|disconnect")}
                        >
                            <EndCallIcon />
                        </IconButton>
                    </Tooltip>
                </div>
            )}
            <div className="mx_HolonetStatusBar_user" ref={userRef}>
                <AccessibleButton
                    className="mx_HolonetStatusBar_profile"
                    onClick={() => setPresenceMenuOpen((open) => !open)}
                    title={_t("holonet_status_bar|status_and_profile")}
                    aria-haspopup="menu"
                    aria-expanded={presenceMenuOpen}
                >
                    <div className="mx_HolonetStatusBar_avatar">
                        <BaseAvatar name={displayName} idName={userId} url={avatarUrl} size="32px" />
                        {presence && (
                            <PresenceBadge state={presence} size={12} className="mx_HolonetStatusBar_presence" />
                        )}
                    </div>
                    <div className="mx_HolonetStatusBar_names">
                        <span className="mx_HolonetStatusBar_name">{displayName}</span>
                        {customStatus ? (
                            <StatusTextView
                                status={customStatus}
                                className="mx_HolonetStatusBar_customStatus"
                                title={customStatus.text}
                            />
                        ) : (
                            <span className="mx_HolonetStatusBar_presenceText">{presenceLabel}</span>
                        )}
                    </div>
                </AccessibleButton>
                <div className="mx_HolonetStatusBar_buttons">
                    <Tooltip label={muteLabel}>
                        <IconButton
                            size="32px"
                            className={classNames({ mx_HolonetStatusBar_off: muted })}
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
                            className={classNames({ mx_HolonetStatusBar_off: deafened })}
                            onClick={() => controls.toggleDeafen()}
                            aria-label={deafenLabel}
                            aria-pressed={deafened}
                        >
                            {deafened ? <HeadphonesOffSolidIcon /> : <HeadphonesSolidIcon />}
                        </IconButton>
                    </Tooltip>
                    <Tooltip label={soundboardLabel}>
                        <IconButton
                            size="32px"
                            className={classNames({ mx_HolonetStatusBar_active: soundboardOpen })}
                            onClick={toggleSoundboard}
                            aria-label={soundboardLabel}
                            aria-expanded={soundboardOpen}
                        >
                            <HolonetSoundboardIcon />
                        </IconButton>
                    </Tooltip>
                </div>
            </div>
            {hologramMenuOpen && hologramRef.current && (
                <HolonetHologramColourMenu
                    current={ownHologram}
                    anchor={hologramRef.current}
                    onPick={pickHologram}
                    onFinished={() => setHologramMenuOpen(false)}
                />
            )}
            {presenceMenuOpen && userRef.current && (
                <HolonetPresenceMenu
                    client={client}
                    current={choice}
                    anchor={userRef.current}
                    onFinished={() => setPresenceMenuOpen(false)}
                />
            )}
            {soundboardOpen && barRef.current && (
                <ContextMenu
                    {...alwaysAboveRightOf(barRef.current.getBoundingClientRect(), ChevronFace.None, 8)}
                    onFinished={() => setSoundboardOpen(false)}
                    managed={false}
                    focusLock={true}
                    wrapperClassName="mx_HolonetSoundboard_wrapper"
                >
                    <HolonetSoundboardPanel callRoomId={callRoomId} onFinished={() => setSoundboardOpen(false)} />
                </ContextMenu>
            )}
        </div>
    );
}
