/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { useSyncExternalStore } from "react";
import { logger } from "matrix-js-sdk/src/logger";

import SettingsStore from "../settings/SettingsStore";
import { type CallHotkeyId } from "./callHotkey";
import { VoiceControls, VoiceControlsEvent } from "./voiceControls";

const CHANNEL = "holonetHotkeys";

/** What the desktop app sends (holonet-hotkeys.ts). */
type DesktopMessage = { type: "status"; available: boolean } | { type: "key"; id: CallHotkeyId; down: boolean };

let available = false;
let paused = false;
let listening = false;
/** Set while signed in. */
let onKey: ((id: CallHotkeyId, down: boolean) => void) | undefined;
const updateListeners = new Set<() => void>();

const update = (): void => updateListeners.forEach((listener) => listener());

/** Listens to the desktop app and asks whether it can do hotkeys. The IPC bridge can't remove listeners: do it once. */
function listenToDesktop(): void {
    if (listening || !window.electron) return;
    listening = true;
    window.electron.on(CHANNEL, (_event, message: DesktopMessage) => {
        if (message.type === "key") {
            onKey?.(message.id, message.down);
        } else {
            available = message.available;
            update();
        }
    });
    window.electron.send(CHANNEL, { type: "status" });
}

/** Whether call hotkeys work here: in the desktop app on Windows. */
export function useCallHotkeysAvailable(): boolean {
    return useSyncExternalStore(
        (listener) => {
            updateListeners.add(listener);
            return () => updateListeners.delete(listener);
        },
        () => available,
    );
}

/**
 * Stops hotkeys from doing anything while a new one is being picked.
 * @param pause - Whether to pause them.
 */
export function pauseCallHotkeys(pause: boolean): void {
    if (paused === pause) return;
    paused = pause;
    window.electron?.send(CHANNEL, { type: "record", active: pause });
    update();
}

/**
 * Plays two short notes, falling for off and rising for on: in a game you can't see whether you're muted.
 * @param on - Whether the microphone or sound was turned on.
 */
function playCue(on: boolean): void {
    try {
        const context = new AudioContext();
        const gain = context.createGain();
        gain.gain.value = 0.08;
        gain.connect(context.destination);
        const notes = on ? [440, 660] : [660, 440];
        notes.forEach((frequency, i) => {
            const note = context.createOscillator();
            note.frequency.value = frequency;
            note.connect(gain);
            note.start(context.currentTime + i * 0.08);
            note.stop(context.currentTime + (i + 1) * 0.08);
            if (i === notes.length - 1) note.onended = () => void context.close();
        });
    } catch (e) {
        logger.warn("Holonet: couldn't play the hotkey sound", e);
    }
}

/**
 * Holonet: push-to-talk, mute and deafen keys that work while another app is in front. The desktop app reads the keys
 * and only does so during a call, for the keys that are set.
 * @param controls - The mute and deafen state, for tests.
 * @returns Stops it.
 */
export function startCallHotkeys(controls: VoiceControls = VoiceControls.instance): () => void {
    let watched = "{}";

    const sync = (): void => {
        const hotkeys = SettingsStore.getValue("Holonet.callHotkeys");
        // Without a key, or where keys can't be read, push-to-talk would leave the microphone off for good
        const pushToTalk = available && SettingsStore.getValue("Holonet.pushToTalk") && !!hotkeys.pushToTalk;
        controls.setPushToTalk(pushToTalk);

        const keys: Partial<Record<CallHotkeyId, number[]>> = {};
        if (available && controls.inCall && !paused) {
            if (pushToTalk) keys.pushToTalk = hotkeys.pushToTalk!.keys;
            if (hotkeys.mute) keys.mute = hotkeys.mute.keys;
            if (hotkeys.deafen) keys.deafen = hotkeys.deafen.keys;
        }
        const next = JSON.stringify(keys);
        if (next === watched) return;
        watched = next;
        window.electron?.send(CHANNEL, { type: "watch", hotkeys: keys });
        // The desktop app reports the release too, but don't depend on it to turn the microphone off
        controls.setTalking(false);
    };

    onKey = (id, down) => {
        if (id === "pushToTalk") {
            controls.setTalking(down && watched !== "{}");
        } else if (down && controls.inCall) {
            if (id === "mute") controls.toggleMute();
            else controls.toggleDeafen();
            playCue(id === "mute" ? !controls.microphoneOff : !controls.deafened);
        }
    };

    // A side mouse button used as a hotkey shouldn't also go back or forward in Holonet
    const onMouseUp = (event: MouseEvent): void => {
        const key = { 3: 0x05, 4: 0x06 }[event.button];
        if (key && Object.values(JSON.parse(watched) as Record<string, number[]>).some((keys) => keys.includes(key))) {
            event.preventDefault();
        }
    };

    updateListeners.add(sync);
    controls.on(VoiceControlsEvent.Change, sync);
    const watchers = (["Holonet.callHotkeys", "Holonet.pushToTalk"] as const).map((setting) =>
        SettingsStore.watchSetting(setting, null, sync),
    );
    window.addEventListener("mouseup", onMouseUp, true);
    listenToDesktop();
    sync();

    return () => {
        updateListeners.delete(sync);
        controls.off(VoiceControlsEvent.Change, sync);
        watchers.forEach((watcher) => SettingsStore.unwatchSetting(watcher));
        window.removeEventListener("mouseup", onMouseUp, true);
        onKey = undefined;
        if (watched !== "{}") window.electron?.send(CHANNEL, { type: "watch", hotkeys: {} });
        // Push-to-talk itself stays on, so signing out during a call doesn't open the microphone
        controls.setTalking(false);
    };
}
