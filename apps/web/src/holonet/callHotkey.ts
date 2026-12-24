/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { _t } from "../languageHandler";

/** What a call hotkey can do. The desktop app knows these names too (holonet-hotkeys.ts). */
export type CallHotkeyId = "pushToTalk" | "mute" | "deafen";

/** A key, mouse button or combination. */
export interface CallHotkey {
    /** Windows virtual key codes. All of them have to be held. */
    keys: number[];
    /** What to call it, such as "Ctrl + M". */
    label: string;
}

/** The hotkeys someone picked. Ones that aren't set are left out. */
export type CallHotkeys = Partial<Record<CallHotkeyId, CallHotkey>>;

/** Modifier keys by `event.key`, with their Windows virtual key codes, in the order they're shown. */
const MODIFIERS = [
    { key: "Control", flag: "ctrlKey", code: 0x11, label: "Ctrl" },
    { key: "Alt", flag: "altKey", code: 0x12, label: "Alt" },
    { key: "Shift", flag: "shiftKey", code: 0x10, label: "Shift" },
] as const;

/** Keys that can't be a hotkey: the Windows key, and keys whose code isn't a real key (dead keys, input methods). */
const UNUSABLE_KEYS = ["Meta", "Dead", "Process", "Unidentified"];

/** Whether this is Ctrl, Alt or Shift, which can be the start of a combination. */
export function isModifier(event: KeyboardEvent): boolean {
    return MODIFIERS.some(({ key }) => key === event.key);
}

function withModifiers(event: KeyboardEvent | MouseEvent, code: number, label: string): CallHotkey {
    const held = MODIFIERS.filter((modifier) => event[modifier.flag] && modifier.code !== code);
    return { keys: [...held.map((m) => m.code), code], label: [...held.map((m) => m.label), label].join(" + ") };
}

function keyLabel(event: KeyboardEvent): string {
    const modifier = MODIFIERS.find(({ key }) => key === event.key);
    if (modifier) return modifier.label;
    // Named by position, since Shift changes what these keys type
    const digit = /^(Digit|Numpad)(\d)$/.exec(event.code);
    if (digit) return digit[1] === "Numpad" ? `Numpad ${digit[2]}` : digit[2];
    if (event.key === " ") return "Space";
    if (event.key.length === 1) return event.key.toUpperCase();
    // "PageUp" -> "Page Up"
    return event.key.replace(/([a-z])([A-Z])/g, "$1 $2");
}

/**
 * Makes a hotkey from a key press.
 * @param event - The key press.
 * @returns The hotkey, or null if that key can't be one.
 */
export function hotkeyFromKey(event: KeyboardEvent): CallHotkey | null {
    // On Windows `keyCode` is the virtual key code, which the desktop app needs and nothing else gives
    const code = event.keyCode;
    if (UNUSABLE_KEYS.includes(event.key) || code <= 0 || code >= 0xe5) return null;
    return withModifiers(event, code, keyLabel(event));
}

/**
 * Makes a hotkey from a mouse button press.
 * @param event - The mouse button press.
 * @returns The hotkey, or null for the left and right buttons.
 */
export function hotkeyFromMouse(event: MouseEvent): CallHotkey | null {
    switch (event.button) {
        case 1:
            return withModifiers(event, 0x04, _t("holonet_call_hotkeys|mouse_middle"));
        case 3:
            return withModifiers(event, 0x05, _t("holonet_call_hotkeys|mouse_back"));
        case 4:
            return withModifiers(event, 0x06, _t("holonet_call_hotkeys|mouse_forward"));
        default:
            return null;
    }
}

/** Whether two hotkeys are the same keys. */
export function isSameHotkey(a: CallHotkey, b: CallHotkey): boolean {
    return a.keys.length === b.keys.length && a.keys.every((key) => b.keys.includes(key));
}
