/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { type StartCallState } from "@element-hq/web-shared-components";
import { EventType, KnownMembership, type Room } from "matrix-js-sdk/src/matrix";
import { isUnstableLivekitTransport } from "matrix-js-sdk/src/matrixrtc";
import { CallType } from "matrix-js-sdk/src/webrtc/call";
import { logger } from "matrix-js-sdk/src/logger";

import { ElementCallMemberEventType } from "../call-types";
import SdkConfig from "../SdkConfig";
import SettingsStore from "../settings/SettingsStore";
import { CallStore } from "../stores/CallStore";
import { SDKContextClass } from "../contexts/SDKContextClass";
import dispatcher from "../dispatcher/dispatcher";
import { Action } from "../dispatcher/actions";
import type { ViewRoomPayload } from "../dispatcher/payloads/ViewRoomPayload";
import { ensureSlotOpen } from "../utils/room/rtcSlot";

/**
 * What double-clicking a room in the room list does.
 * - `"join"`: join or start the room's Matrix call.
 * - `"legacy"`: place a legacy 1:1 voice call (only when the member opted into legacy calls).
 * - `"none"`: nothing, because a call can't be started here (see {@link getRoomListCallAction}).
 */
export type RoomListCallAction = "join" | "legacy" | "none";

/** Whether the user is in a call (Matrix or legacy) in another room than this one. */
function isInCallElsewhere(room: Room): boolean {
    return (
        [...CallStore.instance.connectedCalls].some((call) => call.roomId !== room.roomId) ||
        SDKContextClass.instance.legacyCallHandler.getAllActiveCallsNotInRoom(room.roomId).length > 0
    );
}

/** Whether the server has the voice backend that Matrix calls need. */
function hasVoiceBackend(): boolean {
    return CallStore.instance.getConfiguredRTCTransports().some(isUnstableLivekitTransport);
}

/**
 * Works out what double-clicking a room in the room list should do, following the same rules as the
 * room header's call button: Matrix calls unless the member turned on legacy calls, and no second call
 * while already in a call somewhere else.
 */
export function getRoomListCallAction(room: Room): RoomListCallAction {
    const legacyCallHandler = SDKContextClass.instance.legacyCallHandler;
    // Already in a call in another room: don't start a second one by accident.
    if (isInCallElsewhere(room)) return "none";
    // A legacy call is already going on in this room; there is nothing to join.
    if (legacyCallHandler.getCallForRoom(room.roomId)) return "none";

    const groupCall = CallStore.instance.getCall(room.roomId);
    if (groupCall) return "join";

    const ecConfig = SdkConfig.get("element_call");
    const prefersLegacy = SettingsStore.getValue("enableLegacyCallsVoip") && !ecConfig.use_exclusively;
    const isOneToOne = room.getJoinedMemberCount() <= 2;
    if ((prefersLegacy || ecConfig.disable) && isOneToOne) return "legacy";
    if (ecConfig.disable) return "none";

    const client = room.client;
    const mayStartMatrixCall =
        room.currentState.mayClientSendStateEvent(ElementCallMemberEventType.name, client) && hasVoiceBackend();
    return mayStartMatrixCall ? "join" : "none";
}

/**
 * Works out how the start call button on a hovered room looks: usable, greyed out with the reason why, or
 * absent (undefined) where calls make no sense, such as in an invite or without a voice backend.
 */
export function getStartCallState(room: Room): StartCallState | undefined {
    if (room.getMyMembership() !== KnownMembership.Join) return undefined;
    if (getRoomListCallAction(room) !== "none") return "available";
    if (isInCallElsewhere(room)) return "in_call";
    // A legacy call is already going on in this room
    if (SDKContextClass.instance.legacyCallHandler.getCallForRoom(room.roomId)) return undefined;
    if (SdkConfig.get("element_call").disable || !hasVoiceBackend()) return undefined;
    return "no_permission";
}

/**
 * Holonet: double-clicking a room in the room list, or clicking its start call button, joins the call going on there, or starts one.
 * The call starts with the microphone only and skips the lobby, docked beside the room's chat, the
 * same as clicking a voice room.
 */
export async function startCallFromRoomList(room: Room): Promise<void> {
    const action = getRoomListCallAction(room);
    if (action === "none") {
        logger.info(`Not starting a call from the room list in ${room.roomId}`);
        return;
    }
    if (action === "legacy") {
        await SDKContextClass.instance.legacyCallHandler.placeCall(room.roomId, CallType.Voice);
        return;
    }

    // With MatrixRTC slots turned on (labs), a new call may first need its slot opened, as in the room header.
    if (
        !CallStore.instance.getCall(room.roomId) &&
        SettingsStore.getValue("feature_matrixrtc_slots") &&
        room.currentState.mayClientSendStateEvent(EventType.RTCSlot, room.client) &&
        room.client.matrixRTC.isSlotClosed(room) !== false
    ) {
        if (!(await ensureSlotOpen(room))) return;
    }

    dispatcher.dispatch<ViewRoomPayload>({
        action: Action.ViewRoom,
        room_id: room.roomId,
        metricsTrigger: "RoomList",
        view_call: true,
        voiceOnly: true,
        skipLobby: true,
    });
}
