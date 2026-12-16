/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { describe, expect, it, vi } from "vitest";
import type { BrowserWindow } from "electron";

import {
    clampZoomLevel,
    MAX_ZOOM_LEVEL,
    MIN_ZOOM_LEVEL,
    nextZoomLevel,
    setupHolonetZoom,
    type ZoomStore,
} from "./holonet-zoom.js";

type Handler = (...args: unknown[]) => void;

function setup(saved?: number): {
    fire: (target: "webContents" | "window", name: string, ...args: unknown[]) => void;
    webContents: { getZoomLevel: () => number; setZoomLevel: (level: number) => void; isDestroyed: () => boolean };
    store: ZoomStore & { value?: number };
} {
    const handlers: Record<string, Handler> = {};
    let level = 0;
    const webContents = {
        on: (name: string, fn: Handler) => (handlers[`webContents:${name}`] = fn),
        getZoomLevel: vi.fn(() => level),
        setZoomLevel: vi.fn((l: number) => (level = l)),
        isDestroyed: vi.fn(() => false),
    };
    const window = {
        webContents,
        on: (name: string, fn: Handler) => (handlers[`window:${name}`] = fn),
    } as unknown as BrowserWindow;
    const store = {
        value: saved,
        get(): number | undefined {
            return this.value;
        },
        set(_key: string, value: number): void {
            this.value = value;
        },
    };
    setupHolonetZoom(window, store);
    return {
        fire: (target, name, ...args) => handlers[`${target}:${name}`](...args),
        webContents,
        store,
    };
}

describe("clampZoomLevel", () => {
    it("keeps levels in range", () => {
        expect(clampZoomLevel(1.5)).toBe(1.5);
        expect(clampZoomLevel(100)).toBe(MAX_ZOOM_LEVEL);
        expect(clampZoomLevel(-100)).toBe(MIN_ZOOM_LEVEL);
    });

    it("treats anything that is not a number as 100%", () => {
        expect(clampZoomLevel(undefined)).toBe(0);
        expect(clampZoomLevel("2")).toBe(0);
        expect(clampZoomLevel(Number.NaN)).toBe(0);
    });
});

describe("nextZoomLevel", () => {
    it("steps in and out by half a level", () => {
        expect(nextZoomLevel(0, "in")).toBe(0.5);
        expect(nextZoomLevel(0, "out")).toBe(-0.5);
    });

    it("stops at the limits", () => {
        expect(nextZoomLevel(MAX_ZOOM_LEVEL, "in")).toBe(MAX_ZOOM_LEVEL);
        expect(nextZoomLevel(MIN_ZOOM_LEVEL, "out")).toBe(MIN_ZOOM_LEVEL);
    });
});

describe("setupHolonetZoom", () => {
    it("zooms on Ctrl + scroll and saves the level", () => {
        const { fire, webContents, store } = setup();
        fire("webContents", "zoom-changed", {}, "in");
        fire("webContents", "zoom-changed", {}, "in");
        expect(webContents.setZoomLevel).toHaveBeenLastCalledWith(1);
        expect(store.value).toBe(1);
        fire("webContents", "zoom-changed", {}, "out");
        expect(store.value).toBe(0.5);
    });

    it("puts the saved level back when the page loads", () => {
        const { fire, webContents } = setup(2);
        fire("webContents", "did-finish-load");
        expect(webContents.setZoomLevel).toHaveBeenCalledWith(2);
    });

    it("starts at 100% when nothing is saved", () => {
        const { fire, webContents } = setup();
        fire("webContents", "did-finish-load");
        expect(webContents.setZoomLevel).toHaveBeenCalledWith(0);
    });

    it("saves zoom from the View menu when the window closes", () => {
        const { fire, webContents, store } = setup();
        webContents.setZoomLevel(1.5);
        fire("window", "close");
        expect(store.value).toBe(1.5);
    });

    it("does nothing on close once the page is gone", () => {
        const { fire, webContents, store } = setup(1);
        vi.mocked(webContents.isDestroyed).mockReturnValue(true);
        fire("window", "close");
        expect(store.value).toBe(1);
    });
});
