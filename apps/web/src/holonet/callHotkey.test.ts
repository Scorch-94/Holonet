/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { describe, expect, it } from "vitest";

import { hotkeyFromKey, hotkeyFromMouse, isSameHotkey } from "./callHotkey";

const key = (init: KeyboardEventInit): KeyboardEvent => {
    const event = new KeyboardEvent("keydown", init);
    Object.defineProperty(event, "keyCode", { value: init.keyCode });
    return event;
};

describe("hotkeyFromKey", () => {
    it.each([
        [{ key: "v", code: "KeyV", keyCode: 0x56 }, [0x56], "V"],
        [
            { key: "M", code: "KeyM", keyCode: 0x4d, ctrlKey: true, shiftKey: true },
            [0x11, 0x10, 0x4d],
            "Ctrl + Shift + M",
        ],
        [{ key: "Control", code: "ControlLeft", keyCode: 0x11 }, [0x11], "Ctrl"],
        [{ key: "!", code: "Digit1", keyCode: 0x31, shiftKey: true }, [0x10, 0x31], "Shift + 1"],
        [{ key: "4", code: "Numpad4", keyCode: 0x64 }, [0x64], "Numpad 4"],
        [{ key: " ", code: "Space", keyCode: 0x20 }, [0x20], "Space"],
        [{ key: "PageUp", code: "PageUp", keyCode: 0x21 }, [0x21], "Page Up"],
        [{ key: "F13", code: "F13", keyCode: 0x7c }, [0x7c], "F13"],
    ])("names and codes %o", (init, keys, label) => {
        expect(hotkeyFromKey(key(init))).toEqual({ keys, label });
    });

    it("refuses keys that can't be watched", () => {
        expect(hotkeyFromKey(key({ key: "Meta", keyCode: 0x5b }))).toBeNull();
        expect(hotkeyFromKey(key({ key: "Process", keyCode: 229 }))).toBeNull();
        expect(hotkeyFromKey(key({ key: "x", keyCode: 0 }))).toBeNull();
    });
});

describe("hotkeyFromMouse", () => {
    it("takes middle and side buttons only", () => {
        expect(hotkeyFromMouse(new MouseEvent("mousedown", { button: 3 }))?.keys).toEqual([0x05]);
        expect(hotkeyFromMouse(new MouseEvent("mousedown", { button: 4 }))?.keys).toEqual([0x06]);
        expect(hotkeyFromMouse(new MouseEvent("mousedown", { button: 1 }))?.keys).toEqual([0x04]);
        expect(hotkeyFromMouse(new MouseEvent("mousedown", { button: 0 }))).toBeNull();
        expect(hotkeyFromMouse(new MouseEvent("mousedown", { button: 2 }))).toBeNull();
    });
});

describe("isSameHotkey", () => {
    it("compares the keys, not the order", () => {
        expect(isSameHotkey({ keys: [1, 2], label: "" }, { keys: [2, 1], label: "x" })).toBe(true);
        expect(isSameHotkey({ keys: [1, 2], label: "" }, { keys: [1], label: "" })).toBe(false);
    });
});
