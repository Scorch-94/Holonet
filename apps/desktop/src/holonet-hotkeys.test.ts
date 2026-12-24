/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { EventEmitter } from "node:events";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BrowserWindow } from "electron";

import {
    HotkeyWatcher,
    isSideButtonHotkey,
    loadIsKeyDown,
    parseHotkeys,
    POLL_MS,
    RELEASE_DELAY_MS,
    setupHolonetHotkeys,
} from "./holonet-hotkeys.js";

const { ipc } = vi.hoisted(() => ({ ipc: { listeners: new Map<string, (...args: any[]) => Promise<void>>() } }));
vi.mock("electron", () => ({
    ipcMain: {
        on: (channel: string, fn: (...args: any[]) => Promise<void>) => ipc.listeners.set(channel, fn),
        off: (channel: string) => ipc.listeners.delete(channel),
    },
}));

const CTRL = 0x11;
const M = 0x4d;
const V = 0x56;

describe("parseHotkeys", () => {
    it("keeps known hotkeys with valid keys", () => {
        expect(parseHotkeys({ pushToTalk: [V], mute: [CTRL, M] })).toEqual({ pushToTalk: [V], mute: [CTRL, M] });
    });

    it("drops anything else", () => {
        expect(parseHotkeys(null)).toEqual({});
        expect(parseHotkeys({ other: [V], pushToTalk: [], mute: ["M"], deafen: [1, 2, 3, 4, 5] })).toEqual({});
        expect(parseHotkeys({ mute: [0], deafen: [0x1ff] })).toEqual({});
    });
});

describe("HotkeyWatcher", () => {
    const held = new Set<number>();
    const onChange = vi.fn();
    const isKeyDown = vi.fn((key: number) => held.has(key));
    let watcher: HotkeyWatcher;

    beforeEach(() => {
        vi.useFakeTimers();
        held.clear();
        onChange.mockClear();
        watcher = new HotkeyWatcher(isKeyDown, onChange);
    });

    afterEach(() => {
        watcher.watch({});
        vi.useRealTimers();
    });

    const tick = (ms = POLL_MS): void => void vi.advanceTimersByTime(ms);

    it("reports a press once, and the release", () => {
        watcher.watch({ mute: [M] });
        held.add(M);
        tick(POLL_MS * 5);
        expect(onChange.mock.calls).toEqual([["mute", true]]);
        held.clear();
        tick();
        expect(onChange).toHaveBeenLastCalledWith("mute", false);
    });

    it("keeps push-to-talk on for a moment after letting go", () => {
        watcher.watch({ pushToTalk: [V] });
        held.add(V);
        tick();
        held.clear();
        tick(RELEASE_DELAY_MS / 2);
        expect(onChange.mock.calls).toEqual([["pushToTalk", true]]);
        tick(RELEASE_DELAY_MS);
        expect(onChange).toHaveBeenLastCalledWith("pushToTalk", false);
    });

    it("keeps push-to-talk on when it's pressed again straight away", () => {
        watcher.watch({ pushToTalk: [V] });
        held.add(V);
        tick();
        held.clear();
        tick(RELEASE_DELAY_MS / 2);
        held.add(V);
        tick(RELEASE_DELAY_MS * 3);
        expect(onChange.mock.calls).toEqual([["pushToTalk", true]]);
    });

    it("needs every key of a combination, and prefers the longer one", () => {
        watcher.watch({ mute: [M], deafen: [CTRL, M] });
        held.add(CTRL);
        tick();
        expect(onChange).not.toHaveBeenCalled();
        held.add(M);
        tick();
        expect(onChange.mock.calls).toEqual([["deafen", true]]);
    });

    it("ignores a key that was already held until it's pressed again", () => {
        held.add(M);
        watcher.watch({ mute: [M] });
        tick(POLL_MS * 3);
        expect(onChange).not.toHaveBeenCalled();
        held.clear();
        tick();
        held.add(M);
        tick();
        expect(onChange.mock.calls).toEqual([["mute", true]]);
    });

    it("releases held hotkeys and stops reading keys when there's nothing to watch", () => {
        watcher.watch({ pushToTalk: [V] });
        held.add(V);
        tick();
        watcher.watch({});
        expect(onChange).toHaveBeenLastCalledWith("pushToTalk", false);
        isKeyDown.mockClear();
        tick(1000);
        expect(isKeyDown).not.toHaveBeenCalled();
        expect(onChange).toHaveBeenCalledTimes(2);
    });
});

describe("setupHolonetHotkeys", () => {
    function setup(isKeyDown: ((key: number) => boolean) | null) {
        const webContents = Object.assign(new EventEmitter(), { send: vi.fn(), isDestroyed: () => false });
        const window = Object.assign(new EventEmitter(), { webContents });
        setupHolonetHotkeys(window as unknown as BrowserWindow, Promise.resolve(isKeyDown));
        const receive = (message: unknown, sender: unknown = webContents): Promise<void> =>
            ipc.listeners.get("holonetHotkeys")!({ sender }, message);
        return { webContents, window, receive };
    }

    it("says whether hotkeys are available", async () => {
        const yes = setup(() => false);
        await yes.receive({ type: "status" });
        expect(yes.webContents.send).toHaveBeenCalledWith("holonetHotkeys", { type: "status", available: true });
        const no = setup(null);
        await no.receive({ type: "status" });
        expect(no.webContents.send).toHaveBeenCalledWith("holonetHotkeys", { type: "status", available: false });
    });

    it("sends presses to the page until it reloads, and only listens to the main window", async () => {
        vi.useFakeTimers();
        let down = false;
        const { webContents, receive, window } = setup(() => down);
        await receive({ type: "watch", hotkeys: { mute: [M] } }, {});
        down = true;
        vi.advanceTimersByTime(POLL_MS);
        expect(webContents.send).not.toHaveBeenCalled();

        down = false;
        await receive({ type: "watch", hotkeys: { mute: [M] } });
        down = true;
        vi.advanceTimersByTime(POLL_MS);
        expect(webContents.send).toHaveBeenLastCalledWith("holonetHotkeys", { type: "key", id: "mute", down: true });

        webContents.emit("did-navigate");
        webContents.send.mockClear();
        down = false;
        vi.advanceTimersByTime(POLL_MS * 5);
        expect(webContents.send).not.toHaveBeenCalled();
        window.emit("closed");
        expect(ipc.listeners.has("holonetHotkeys")).toBe(false);
        vi.useRealTimers();
    });

    it("stops a side button from navigating while it's a hotkey or being picked", async () => {
        vi.useFakeTimers();
        const { receive } = setup(() => false);
        expect(isSideButtonHotkey("browser-backward")).toBe(false);
        await receive({ type: "watch", hotkeys: { pushToTalk: [0x05] } });
        expect(isSideButtonHotkey("browser-backward")).toBe(true);
        expect(isSideButtonHotkey("browser-forward")).toBe(false);
        await receive({ type: "watch", hotkeys: {} });
        expect(isSideButtonHotkey("browser-backward")).toBe(false);

        await receive({ type: "record", active: true });
        expect(isSideButtonHotkey("browser-forward")).toBe(true);
        await receive({ type: "record", active: false });
        expect(isSideButtonHotkey("browser-forward")).toBe(true);
        vi.advanceTimersByTime(1000);
        expect(isSideButtonHotkey("browser-forward")).toBe(false);
        vi.useRealTimers();
    });
});

describe("loadIsKeyDown", () => {
    it.skipIf(process.platform === "win32")("is only available on Windows", async () => {
        await expect(loadIsKeyDown()).resolves.toBeNull();
    });

    // Presses a real key (F24, which nothing uses) through Windows; the Holonet build runs this on Windows
    it.runIf(process.platform === "win32")("reads real keys", async () => {
        const { default: koffi } = await import("koffi");
        const press = koffi
            .load("user32.dll")
            .func("void __stdcall keybd_event(uint8_t bVk, uint8_t bScan, uint32_t dwFlags, uintptr_t dwExtraInfo)");
        const F24 = 0x87;
        const KEYEVENTF_KEYUP = 2;
        const isKeyDown = (await loadIsKeyDown())!;
        expect(isKeyDown).not.toBeNull();
        expect(isKeyDown(F24)).toBe(false);
        press(F24, 0, 0, 0);
        try {
            await vi.waitFor(() => expect(isKeyDown(F24)).toBe(true));
        } finally {
            press(F24, 0, KEYEVENTF_KEYUP, 0);
        }
        await vi.waitFor(() => expect(isKeyDown(F24)).toBe(false));
    });
});
