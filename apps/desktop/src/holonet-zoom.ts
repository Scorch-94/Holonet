/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import type { BrowserWindow, Event } from "electron";

/** How much one Ctrl + scroll step changes the zoom level. Same step as the View menu's Zoom in / Zoom out. */
export const ZOOM_STEP = 0.5;
/** Smallest zoom level reachable with Ctrl + scroll (about 58%). */
export const MIN_ZOOM_LEVEL = -3;
/** Largest zoom level reachable with Ctrl + scroll (about 250%). */
export const MAX_ZOOM_LEVEL = 5;

/** The part of the desktop store this file needs. */
export interface ZoomStore {
    get(key: "holonetZoomLevel"): number | undefined;
    set(key: "holonetZoomLevel", value: number): void;
}

/**
 * Keeps a zoom level within the range Ctrl + scroll allows, and turns anything that is not a number into 0 (100%).
 * @param level - the zoom level to check
 */
export function clampZoomLevel(level: unknown): number {
    if (typeof level !== "number" || !Number.isFinite(level)) return 0;
    return Math.min(MAX_ZOOM_LEVEL, Math.max(MIN_ZOOM_LEVEL, level));
}

/**
 * Works out the zoom level after one Ctrl + scroll step.
 * @param current - the zoom level now
 * @param direction - "in" when scrolling up, "out" when scrolling down, as Electron reports it
 */
export function nextZoomLevel(current: number, direction: "in" | "out"): number {
    return clampZoomLevel(current + (direction === "in" ? ZOOM_STEP : -ZOOM_STEP));
}

/**
 * Lets the user scale the whole app with Ctrl + scroll (⌘ + scroll on macOS), and keeps the zoom level between
 * restarts.
 *
 * Electron does not zoom on Ctrl + scroll by itself: it only reports the request with a `zoom-changed` event, so
 * the zoom is applied here. The level is saved when it changes by scrolling and when the window closes (to catch
 * Ctrl + plus / minus / 0 from the View menu too), and put back each time the page loads.
 * @param window - the main window
 * @param store - where the zoom level is saved
 */
export function setupHolonetZoom(window: BrowserWindow, store: ZoomStore): void {
    const webContents = window.webContents;

    webContents.on("zoom-changed", (_event: Event, direction: "in" | "out") => {
        const level = nextZoomLevel(webContents.getZoomLevel(), direction);
        webContents.setZoomLevel(level);
        store.set("holonetZoomLevel", level);
    });

    webContents.on("did-finish-load", () => {
        webContents.setZoomLevel(clampZoomLevel(store.get("holonetZoomLevel")));
    });

    window.on("close", () => {
        if (webContents.isDestroyed()) return;
        store.set("holonetZoomLevel", clampZoomLevel(webContents.getZoomLevel()));
    });
}
