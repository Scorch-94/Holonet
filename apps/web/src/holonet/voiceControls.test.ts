/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { EventEmitter } from "events";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { setCallSoundMuted, VoiceControls, VoiceControlsEvent } from "./voiceControls";
import { type CallStore, CallStoreEvent } from "../stores/CallStore";
import { type Call, CallEvent, ElementCall } from "../models/Call";

type FakeCall = ElementCall & { setMicrophoneEnabled: ReturnType<typeof vi.fn> };

function makeCall(microphoneEnabled: boolean | null = true): FakeCall {
    const call = Object.create(ElementCall.prototype) as FakeCall;
    Object.assign(call, new EventEmitter(), {
        microphoneEnabled,
        setMicrophoneEnabled: vi.fn().mockResolvedValue(undefined),
        disconnect: vi.fn().mockResolvedValue(undefined),
    });
    return call;
}

function makeStore(): CallStore & { connect: (...calls: Call[]) => void } {
    const store = new EventEmitter() as unknown as CallStore & { connect: (...calls: Call[]) => void };
    let connected = new Set<Call>();
    Object.defineProperty(store, "connectedCalls", { get: () => connected });
    store.connect = (...calls: Call[]) => {
        const prev = connected;
        connected = new Set(calls);
        store.emit(CallStoreEvent.ConnectedCalls, connected, prev);
    };
    return store;
}

describe("VoiceControls", () => {
    let store: ReturnType<typeof makeStore>;
    let controls: VoiceControls;

    beforeEach(() => {
        store = makeStore();
        controls = new VoiceControls(store);
    });

    afterEach(() => controls.destroy());

    it("starts unmuted and undeafened", () => {
        expect(controls.muted).toBe(false);
        expect(controls.deafened).toBe(false);
        expect(controls.microphoneOff).toBe(false);
    });

    it("turns the microphone of a connected call off and on", () => {
        const call = makeCall(true);
        store.connect(call);
        controls.toggleMute();
        expect(call.setMicrophoneEnabled).toHaveBeenLastCalledWith(false);
        call.microphoneEnabled = false;
        controls.toggleMute();
        expect(call.setMicrophoneEnabled).toHaveBeenLastCalledWith(true);
    });

    it("joins a call muted when muted beforehand", () => {
        controls.toggleMute();
        const call = makeCall(true);
        store.connect(call);
        expect(call.setMicrophoneEnabled).toHaveBeenCalledWith(false);
    });

    it("turns the microphone off while deafened and back on after", () => {
        const call = makeCall(true);
        store.connect(call);
        controls.toggleDeafen();
        expect(controls.microphoneOff).toBe(true);
        expect(call.setMicrophoneEnabled).toHaveBeenLastCalledWith(false);
        call.microphoneEnabled = false;
        controls.toggleDeafen();
        expect(controls.microphoneOff).toBe(false);
        expect(call.setMicrophoneEnabled).toHaveBeenLastCalledWith(true);
    });

    it("keeps the microphone off after undeafening if it was muted", () => {
        controls.toggleMute();
        controls.toggleDeafen();
        controls.toggleDeafen();
        expect(controls.microphoneOff).toBe(true);
    });

    it("undoes mute and deafen when mute is pressed while deafened", () => {
        controls.toggleDeafen();
        controls.toggleMute();
        expect(controls.deafened).toBe(false);
        expect(controls.muted).toBe(false);
    });

    it("follows the microphone being switched in the call", () => {
        const call = makeCall(true);
        store.connect(call);
        const onChange = vi.fn();
        controls.on(VoiceControlsEvent.Change, onChange);
        call.emit(CallEvent.MicrophoneChanged, false);
        expect(controls.muted).toBe(true);
        expect(onChange).toHaveBeenCalled();
    });

    it("starts the next call unmuted after leaving a call muted", () => {
        const first = makeCall(true);
        store.connect(first);
        // Element Call reporting the microphone off as it hangs up
        first.emit(CallEvent.MicrophoneChanged, false);
        expect(controls.muted).toBe(true);
        store.connect();
        expect(controls.muted).toBe(false);

        const next = makeCall(true);
        store.connect(next);
        expect(next.setMicrophoneEnabled).not.toHaveBeenCalled();
        expect(controls.microphoneOff).toBe(false);
    });

    it("starts the next call unmuted after leaving a call deafened", () => {
        store.connect(makeCall(true));
        controls.toggleDeafen();
        store.connect();
        expect(controls.deafened).toBe(false);
        expect(controls.microphoneOff).toBe(false);
    });

    describe("with push-to-talk", () => {
        beforeEach(() => controls.setPushToTalk(true));

        it("joins with the microphone off and turns it on only while talking", () => {
            const call = makeCall(true);
            store.connect(call);
            expect(call.setMicrophoneEnabled).toHaveBeenLastCalledWith(false);
            controls.setTalking(true);
            expect(controls.talking).toBe(true);
            expect(call.setMicrophoneEnabled).toHaveBeenLastCalledWith(true);
            controls.setTalking(false);
            expect(call.setMicrophoneEnabled).toHaveBeenLastCalledWith(false);
            expect(call.setMicrophoneEnabled).toHaveBeenCalledTimes(3);
        });

        it("turns the microphone off after a press too quick for the call to report", () => {
            const call = makeCall(false);
            store.connect(call);
            controls.setTalking(true);
            controls.setTalking(false);
            expect(call.setMicrophoneEnabled).toHaveBeenLastCalledWith(false);
        });

        it("stays off while muted or deafened", () => {
            const call = makeCall(true);
            store.connect(call);
            controls.toggleMute();
            controls.setTalking(true);
            expect(controls.talking).toBe(false);
            expect(call.setMicrophoneEnabled).not.toHaveBeenCalledWith(true);
            controls.toggleMute();
            expect(call.setMicrophoneEnabled).toHaveBeenLastCalledWith(true);
        });

        it("turns the microphone back off when the call opens it by itself", () => {
            const call = makeCall(true);
            store.connect(call);
            call.setMicrophoneEnabled.mockClear();
            call.emit(CallEvent.MicrophoneChanged, true);
            expect(call.setMicrophoneEnabled).toHaveBeenCalledWith(false);
            call.setMicrophoneEnabled.mockClear();
            call.emit(CallEvent.MicrophoneChanged, false);
            expect(call.setMicrophoneEnabled).not.toHaveBeenCalled();
            expect(controls.muted).toBe(false);
        });

        it("goes back to an open microphone when switched off", () => {
            const call = makeCall(true);
            store.connect(call);
            controls.setPushToTalk(false);
            expect(call.setMicrophoneEnabled).toHaveBeenLastCalledWith(true);
        });
    });

    it("reports whether you're in a call", () => {
        expect(controls.inCall).toBe(false);
        store.connect(makeCall());
        expect(controls.inCall).toBe(true);
    });

    it("disconnects from every call", async () => {
        const call = makeCall();
        store.connect(call);
        await controls.disconnect();
        expect(call.disconnect).toHaveBeenCalled();
    });
});

describe("setCallSoundMuted", () => {
    function makeRoot(src: string) {
        const audio = { muted: false };
        const root = {
            querySelectorAll: (selector: string) =>
                selector === "iframe" ? [{ src, contentDocument: { querySelectorAll: () => [audio] } }] : [],
        } as unknown as Document;
        return { root, audio };
    }

    it("silences and restores Element Call's audio", () => {
        const { root, audio } = makeRoot("http://localhost/widgets/element-call/index.html");
        setCallSoundMuted(true, root);
        expect(audio.muted).toBe(true);
        setCallSoundMuted(false, root);
        expect(audio.muted).toBe(false);
    });

    it("leaves other frames alone", () => {
        const { root, audio } = makeRoot("https://example.org/widget.html");
        setCallSoundMuted(true, root);
        expect(audio.muted).toBe(false);
    });
});
