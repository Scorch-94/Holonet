/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TypedEventEmitter } from "matrix-js-sdk/src/matrix";

import { pauseCallHotkeys, startCallHotkeys } from "./callHotkeys";
import { type VoiceControls, VoiceControlsEvent } from "./voiceControls";
import SettingsStore from "../settings/SettingsStore";
import { SettingLevel } from "../settings/SettingLevel";

class FakeControls extends TypedEventEmitter<VoiceControlsEvent, { [VoiceControlsEvent.Change]: () => void }> {
    public inCall = false;
    public microphoneOff = false;
    public deafened = false;
    public setPushToTalk = vi.fn();
    public setTalking = vi.fn();
    public toggleMute = vi.fn();
    public toggleDeafen = vi.fn();
}

// The desktop bridge is only listened to once, as it can't remove listeners
const send = vi.fn();
let receive: (message: unknown) => void;

describe("startCallHotkeys", () => {
    let controls: FakeControls;
    let stop: () => void;

    beforeEach(async () => {
        window.electron = {
            send,
            on: (_channel: string, listener: (event: unknown, message: unknown) => void) => {
                receive = (message) => listener({}, message);
            },
        } as unknown as Electron;
        await SettingsStore.setValue("Holonet.pushToTalk", null, SettingLevel.DEVICE, true);
        await SettingsStore.setValue("Holonet.callHotkeys", null, SettingLevel.DEVICE, {
            pushToTalk: { keys: [0x05], label: "Mouse back button" },
            mute: { keys: [0x4d], label: "M" },
        });
        controls = new FakeControls();
        stop = startCallHotkeys(controls as unknown as VoiceControls);
        receive({ type: "status", available: true });
        send.mockClear();
    });

    afterEach(() => {
        stop();
        delete window.electron;
    });

    const setInCall = (inCall: boolean): void => {
        controls.inCall = inCall;
        controls.emit(VoiceControlsEvent.Change);
    };

    it("only watches the keys during a call", () => {
        expect(send).not.toHaveBeenCalled();
        setInCall(true);
        expect(send).toHaveBeenCalledWith("holonetHotkeys", {
            type: "watch",
            hotkeys: { pushToTalk: [0x05], mute: [0x4d] },
        });
        setInCall(false);
        expect(send).toHaveBeenLastCalledWith("holonetHotkeys", { type: "watch", hotkeys: {} });
        expect(controls.setTalking).toHaveBeenLastCalledWith(false);
    });

    it("talks while the push-to-talk key is held, and mutes and deafens on press", () => {
        expect(controls.setPushToTalk).toHaveBeenLastCalledWith(true);
        setInCall(true);
        receive({ type: "key", id: "pushToTalk", down: true });
        expect(controls.setTalking).toHaveBeenLastCalledWith(true);
        receive({ type: "key", id: "pushToTalk", down: false });
        expect(controls.setTalking).toHaveBeenLastCalledWith(false);

        receive({ type: "key", id: "mute", down: true });
        receive({ type: "key", id: "mute", down: false });
        expect(controls.toggleMute).toHaveBeenCalledTimes(1);
        receive({ type: "key", id: "deafen", down: true });
        expect(controls.toggleDeafen).toHaveBeenCalledTimes(1);
    });

    it("picks up remapped keys during a call", async () => {
        setInCall(true);
        await SettingsStore.setValue("Holonet.callHotkeys", null, SettingLevel.DEVICE, {
            pushToTalk: { keys: [0x56], label: "V" },
        });
        expect(send).toHaveBeenLastCalledWith("holonetHotkeys", { type: "watch", hotkeys: { pushToTalk: [0x56] } });
    });

    it("doesn't use push-to-talk without a key or without the desktop app's help", async () => {
        receive({ type: "status", available: false });
        expect(controls.setPushToTalk).toHaveBeenLastCalledWith(false);
        receive({ type: "status", available: true });
        expect(controls.setPushToTalk).toHaveBeenLastCalledWith(true);
        await SettingsStore.setValue("Holonet.callHotkeys", null, SettingLevel.DEVICE, {});
        expect(controls.setPushToTalk).toHaveBeenLastCalledWith(false);
    });

    it("pauses while a key is being picked", () => {
        setInCall(true);
        pauseCallHotkeys(true);
        expect(send).toHaveBeenLastCalledWith("holonetHotkeys", { type: "watch", hotkeys: {} });
        expect(controls.setPushToTalk).toHaveBeenLastCalledWith(true);
        pauseCallHotkeys(false);
        expect(send).toHaveBeenLastCalledWith("holonetHotkeys", {
            type: "watch",
            hotkeys: { pushToTalk: [0x05], mute: [0x4d] },
        });
    });

    it("stops a side button used as a hotkey from navigating", () => {
        const release = (button: number): boolean =>
            window.dispatchEvent(new MouseEvent("mouseup", { button, cancelable: true }));
        expect(release(3)).toBe(true);
        setInCall(true);
        expect(release(3)).toBe(false);
        expect(release(4)).toBe(true);
    });
});
