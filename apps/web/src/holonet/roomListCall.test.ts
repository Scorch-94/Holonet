/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { KnownMembership, type Room } from "matrix-js-sdk/src/matrix";
import { CallType } from "matrix-js-sdk/src/webrtc/call";

import { getRoomListCallAction, getStartCallState, startCallFromRoomList } from "./roomListCall";
import { CallStore } from "../stores/CallStore";
import { SDKContextClass } from "../contexts/SDKContextClass";
import SettingsStore from "../settings/SettingsStore";
import SdkConfig from "../SdkConfig";
import dispatcher from "../dispatcher/dispatcher";
import { Action } from "../dispatcher/actions";
import { ensureSlotOpen } from "../utils/room/rtcSlot";
import type { Call } from "../models/Call";

vi.mock("../stores/CallStore", () => ({
    CallStore: {
        instance: {
            connectedCalls: new Set(),
            getCall: vi.fn(),
            getConfiguredRTCTransports: vi.fn(),
        },
    },
}));

vi.mock("../contexts/SDKContextClass", () => ({
    SDKContextClass: {
        instance: {
            legacyCallHandler: {
                getAllActiveCallsNotInRoom: vi.fn(),
                getCallForRoom: vi.fn(),
                placeCall: vi.fn(),
            },
        },
    },
}));

vi.mock("../utils/room/rtcSlot", () => ({ ensureSlotOpen: vi.fn() }));

const legacyCallHandler = (): typeof SDKContextClass.instance.legacyCallHandler =>
    SDKContextClass.instance.legacyCallHandler;

const ROOM_ID = "!room:trevors.cloud";
const LIVEKIT = { type: "livekit", livekit_service_url: "https://livekit.trevors.cloud" };

function makeRoom({ members = 5, mayCall = true, slotClosed = false, membership = KnownMembership.Join } = {}): Room {
    return {
        roomId: ROOM_ID,
        getJoinedMemberCount: () => members,
        getMyMembership: () => membership,
        currentState: { mayClientSendStateEvent: () => mayCall },
        client: { matrixRTC: { isSlotClosed: () => slotClosed } },
    } as unknown as Room;
}

describe("room list calls", () => {
    let settings: Record<string, boolean>;
    let ecConfig: { disable?: boolean; use_exclusively?: boolean };

    beforeEach(() => {
        settings = { enableLegacyCallsVoip: false, feature_matrixrtc_slots: false };
        ecConfig = {};
        vi.spyOn(SettingsStore, "getValue").mockImplementation(((name: string) => settings[name]) as any);
        vi.spyOn(SdkConfig, "get").mockImplementation(((key: string) =>
            key === "element_call" ? ecConfig : undefined) as any);
        (CallStore.instance.connectedCalls as Set<Call>).clear();
        vi.mocked(CallStore.instance.getCall).mockReturnValue(null);
        vi.mocked(CallStore.instance.getConfiguredRTCTransports).mockReturnValue([LIVEKIT]);
        vi.mocked(legacyCallHandler().getAllActiveCallsNotInRoom).mockReturnValue([]);
        vi.mocked(legacyCallHandler().getCallForRoom).mockReturnValue(null);
        vi.mocked(ensureSlotOpen).mockResolvedValue(true);
    });

    afterEach(() => {
        vi.restoreAllMocks();
        vi.mocked(legacyCallHandler().placeCall).mockClear();
        vi.mocked(ensureSlotOpen).mockClear();
    });

    describe("getRoomListCallAction", () => {
        it("starts a Matrix call in a room with no call", () => {
            expect(getRoomListCallAction(makeRoom())).toBe("join");
        });

        it("starts a Matrix call in a DM too, by default", () => {
            expect(getRoomListCallAction(makeRoom({ members: 2 }))).toBe("join");
        });

        it("joins the call going on in the room", () => {
            vi.mocked(CallStore.instance.getCall).mockReturnValue({ roomId: ROOM_ID } as Call);
            expect(getRoomListCallAction(makeRoom({ mayCall: false }))).toBe("join");
        });

        it("does nothing while already in a call in another room", () => {
            (CallStore.instance.connectedCalls as Set<Call>).add({ roomId: "!other:trevors.cloud" } as Call);
            expect(getRoomListCallAction(makeRoom())).toBe("none");
        });

        it("does nothing while in a legacy call in another room", () => {
            vi.mocked(legacyCallHandler().getAllActiveCallsNotInRoom).mockReturnValue([{} as any]);
            expect(getRoomListCallAction(makeRoom())).toBe("none");
        });

        it("does nothing when a legacy call is already going on in the room", () => {
            vi.mocked(legacyCallHandler().getCallForRoom).mockReturnValue({} as any);
            expect(getRoomListCallAction(makeRoom())).toBe("none");
        });

        it("does nothing when the member may not start calls in the room", () => {
            expect(getRoomListCallAction(makeRoom({ mayCall: false }))).toBe("none");
        });

        it("does nothing when the server has no voice backend", () => {
            vi.mocked(CallStore.instance.getConfiguredRTCTransports).mockReturnValue([]);
            expect(getRoomListCallAction(makeRoom())).toBe("none");
        });

        it("places a legacy call in a DM when legacy calls are turned on", () => {
            settings.enableLegacyCallsVoip = true;
            expect(getRoomListCallAction(makeRoom({ members: 2 }))).toBe("legacy");
        });

        it("still uses Matrix calls in group rooms when legacy calls are turned on", () => {
            settings.enableLegacyCallsVoip = true;
            expect(getRoomListCallAction(makeRoom())).toBe("join");
        });

        it("ignores the legacy setting when the config only allows Matrix calls", () => {
            settings.enableLegacyCallsVoip = true;
            ecConfig.use_exclusively = true;
            expect(getRoomListCallAction(makeRoom({ members: 2 }))).toBe("join");
        });

        it("uses legacy calls in DMs, and nothing in group rooms, when Matrix calls are turned off", () => {
            ecConfig.disable = true;
            expect(getRoomListCallAction(makeRoom({ members: 2 }))).toBe("legacy");
            expect(getRoomListCallAction(makeRoom())).toBe("none");
        });
    });

    describe("getStartCallState", () => {
        it("offers a call where one can be started", () => {
            expect(getStartCallState(makeRoom())).toBe("available");
        });

        it("says so while already in a call in another room", () => {
            CallStore.instance.connectedCalls.add({ roomId: "!other:trevors.cloud" } as Call);
            expect(getStartCallState(makeRoom())).toBe("in_call");
        });

        it("says so when the member may not start calls in the room", () => {
            expect(getStartCallState(makeRoom({ mayCall: false }))).toBe("no_permission");
        });

        it("shows no button in a room the user hasn't joined", () => {
            expect(getStartCallState(makeRoom({ membership: KnownMembership.Invite }))).toBeUndefined();
        });

        it("shows no button while a legacy call is going on in the room", () => {
            vi.mocked(legacyCallHandler().getCallForRoom).mockReturnValue({} as any);
            expect(getStartCallState(makeRoom())).toBeUndefined();
        });

        it("shows no button when the server has no voice backend", () => {
            vi.mocked(CallStore.instance.getConfiguredRTCTransports).mockReturnValue([]);
            expect(getStartCallState(makeRoom())).toBeUndefined();
        });
    });

    describe("startCallFromRoomList", () => {
        it("opens the room's call with the microphone only, skipping the lobby", async () => {
            const dispatchSpy = vi.spyOn(dispatcher, "dispatch").mockImplementation(() => {});
            await startCallFromRoomList(makeRoom());
            expect(dispatchSpy).toHaveBeenCalledWith({
                action: Action.ViewRoom,
                room_id: ROOM_ID,
                metricsTrigger: "RoomList",
                view_call: true,
                voiceOnly: true,
                skipLobby: true,
            });
        });

        it("places a legacy voice call when that is the member's choice", async () => {
            settings.enableLegacyCallsVoip = true;
            const dispatchSpy = vi.spyOn(dispatcher, "dispatch").mockImplementation(() => {});
            await startCallFromRoomList(makeRoom({ members: 2 }));
            expect(legacyCallHandler().placeCall).toHaveBeenCalledWith(ROOM_ID, CallType.Voice);
            expect(dispatchSpy).not.toHaveBeenCalled();
        });

        it("does nothing when no call can be started", async () => {
            const dispatchSpy = vi.spyOn(dispatcher, "dispatch").mockImplementation(() => {});
            await startCallFromRoomList(makeRoom({ mayCall: false }));
            expect(dispatchSpy).not.toHaveBeenCalled();
            expect(legacyCallHandler().placeCall).not.toHaveBeenCalled();
        });

        it("opens the call slot first when MatrixRTC slots are turned on", async () => {
            settings.feature_matrixrtc_slots = true;
            const dispatchSpy = vi.spyOn(dispatcher, "dispatch").mockImplementation(() => {});
            await startCallFromRoomList(makeRoom({ slotClosed: true }));
            expect(ensureSlotOpen).toHaveBeenCalled();
            expect(dispatchSpy).toHaveBeenCalled();
        });

        it("doesn't start the call when the slot can't be opened", async () => {
            settings.feature_matrixrtc_slots = true;
            vi.mocked(ensureSlotOpen).mockResolvedValue(false);
            const dispatchSpy = vi.spyOn(dispatcher, "dispatch").mockImplementation(() => {});
            await startCallFromRoomList(makeRoom({ slotClosed: true }));
            expect(dispatchSpy).not.toHaveBeenCalled();
        });
    });
});
