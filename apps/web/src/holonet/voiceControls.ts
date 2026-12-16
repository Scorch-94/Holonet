/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { TypedEventEmitter } from "matrix-js-sdk/src/matrix";
import { logger } from "matrix-js-sdk/src/logger";

import { CallStore, CallStoreEvent } from "../stores/CallStore";
import { type Call, CallEvent, ElementCall } from "../models/Call";

export enum VoiceControlsEvent {
    Change = "change",
}

type EventMap = { [VoiceControlsEvent.Change]: () => void };

/** How often the call's sound is checked while deafened, to catch people who join and a reloaded call. */
const DEAFEN_RESCAN_MS = 1000;

/**
 * Holonet: the mute and deafen buttons of the status bar.
 *
 * They can be set before joining a call, and apply to every call you're connected to. Leaving your
 * last call clears them, so every call after that starts with the microphone on:
 * - mute turns your microphone off;
 * - deafen silences everyone else in the call and turns your microphone off too. Undeafening turns the
 *   microphone back on unless you had muted it yourself, and pressing mute while deafened undoes both.
 */
export class VoiceControls extends TypedEventEmitter<VoiceControlsEvent, EventMap> {
    private static internalInstance: VoiceControls | null = null;

    public static get instance(): VoiceControls {
        VoiceControls.internalInstance ??= new VoiceControls(CallStore.instance);
        return VoiceControls.internalInstance;
    }

    private mutedState = false;
    private deafenedState = false;
    private watchedCalls = new Set<Call>();
    private rescanTimer: number | undefined;

    public constructor(private readonly callStore: CallStore) {
        super();
        callStore.on(CallStoreEvent.ConnectedCalls, this.onConnectedCalls);
        this.onConnectedCalls(callStore.connectedCalls);
    }

    /** Whether you muted your microphone. */
    public get muted(): boolean {
        return this.mutedState;
    }

    /** Whether you silenced everyone else. */
    public get deafened(): boolean {
        return this.deafenedState;
    }

    /** Whether your microphone should be off, from muting or deafening. */
    public get microphoneOff(): boolean {
        return this.mutedState || this.deafenedState;
    }

    /** Whether you're connected to any call. */
    public get inCall(): boolean {
        return this.callStore.connectedCalls.size > 0;
    }

    public toggleMute(): void {
        if (this.deafenedState) {
            // Like the microphone button in other voice apps: pressing it while deafened brings you back
            this.deafenedState = false;
            this.mutedState = false;
        } else {
            this.mutedState = !this.mutedState;
        }
        this.apply();
    }

    public toggleDeafen(): void {
        this.deafenedState = !this.deafenedState;
        this.apply();
    }

    /** Disconnects from every call you're in. */
    public async disconnect(): Promise<void> {
        await Promise.all([...this.callStore.connectedCalls].map((call) => call.disconnect().catch(logger.warn)));
    }

    public destroy(): void {
        this.callStore.off(CallStoreEvent.ConnectedCalls, this.onConnectedCalls);
        for (const call of this.watchedCalls) call.off(CallEvent.MicrophoneChanged, this.onMicrophoneChanged);
        this.watchedCalls.clear();
        window.clearInterval(this.rescanTimer);
        if (VoiceControls.internalInstance === this) VoiceControls.internalInstance = null;
    }

    private apply(): void {
        for (const call of this.callStore.connectedCalls) this.applyMicrophone(call);
        this.applySound();
        this.emit(VoiceControlsEvent.Change);
    }

    private applyMicrophone(call: Call): void {
        if (!(call instanceof ElementCall)) return;
        const enabled = !this.microphoneOff;
        if (call.microphoneEnabled === enabled) return;
        call.setMicrophoneEnabled(enabled).catch((e) => logger.warn("Holonet: could not change the microphone", e));
    }

    private applySound(): void {
        setCallSoundMuted(this.deafenedState);
        window.clearInterval(this.rescanTimer);
        this.rescanTimer = undefined;
        if (this.deafenedState && this.inCall) {
            this.rescanTimer = window.setInterval(() => setCallSoundMuted(true), DEAFEN_RESCAN_MS);
        }
    }

    private readonly onConnectedCalls = (calls: Set<Call>): void => {
        // Leaving your last call clears mute and deafen, so the next call starts with the microphone on
        // (Element Call can also report the microphone off as it hangs up, which must not carry over).
        if (calls.size === 0 && this.watchedCalls.size > 0) {
            this.mutedState = false;
            this.deafenedState = false;
        }
        for (const call of this.watchedCalls) {
            if (!calls.has(call)) {
                call.off(CallEvent.MicrophoneChanged, this.onMicrophoneChanged);
                this.watchedCalls.delete(call);
            }
        }
        for (const call of calls) {
            if (this.watchedCalls.has(call)) continue;
            this.watchedCalls.add(call);
            call.on(CallEvent.MicrophoneChanged, this.onMicrophoneChanged);
            // A call joined while muted or deafened starts that way
            if (this.microphoneOff) this.applyMicrophone(call);
        }
        this.applySound();
        this.emit(VoiceControlsEvent.Change);
    };

    /** The microphone was switched in the call itself: follow it, unless deafened. */
    private readonly onMicrophoneChanged = (enabled: boolean): void => {
        if (this.deafenedState) return;
        if (this.mutedState === !enabled) return;
        this.mutedState = !enabled;
        this.emit(VoiceControlsEvent.Change);
    };
}

/**
 * Silences or restores the sound of Element Call: the audio and video elements that play other
 * people. Element Call runs in a same-origin frame, or in the page itself with the React embedding
 * (where every audio element of the page is silenced, Element's own sounds included).
 * @param muted - Whether to silence it.
 * @param root - The document to look in, for tests.
 */
export function setCallSoundMuted(muted: boolean, root: Document = document): void {
    const documents: Document[] = [];
    for (const frame of root.querySelectorAll<HTMLIFrameElement>("iframe")) {
        if (!frame.src.includes("element-call")) continue;
        try {
            if (frame.contentDocument) documents.push(frame.contentDocument);
        } catch {
            // Not same-origin: nothing we can do
        }
    }
    const media = [
        ...documents.flatMap((doc) => [...doc.querySelectorAll<HTMLMediaElement>("audio, video")]),
        // The React embedding plays people's audio in the page itself
        ...(ElementCall.usesReactComponent ? root.querySelectorAll<HTMLMediaElement>("audio") : []),
    ];
    for (const element of media) {
        if (element.muted !== muted) element.muted = muted;
    }
}
