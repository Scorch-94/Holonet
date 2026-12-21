/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import fs from "node:fs";
import path from "node:path";
import { app, shell } from "electron";

/**
 * Finds the Squirrel install folder (`<package id>`, holding `Update.exe` and the `app-<version>` folders) that the
 * running app was started from.
 *
 * @param execPath - Path of the running executable.
 * @param platform - The current platform.
 * @param exists - Checks whether a file exists.
 * @returns The install folder, or undefined when the app isn't a Squirrel install on Windows.
 */
export function getSquirrelRootDir(
    execPath: string = process.execPath,
    platform: NodeJS.Platform = process.platform,
    exists: (file: string) => boolean = fs.existsSync,
): string | undefined {
    if (platform !== "win32") return undefined;

    const appDir = path.win32.dirname(execPath);
    const rootDir = path.win32.dirname(appDir);
    if (!path.win32.basename(appDir).startsWith("app-")) return undefined;
    if (!exists(path.win32.join(rootDir, "Update.exe"))) return undefined;
    return rootDir;
}

/**
 * Picks the Windows App User Model ID for the running app.
 *
 * Windows groups a window under a pinned taskbar icon only when the window's ID matches the ID stored in the
 * shortcut that was pinned. Squirrel's installer makes the Start menu and desktop shortcuts with the ID
 * `com.squirrel.<package id>.<exe name>`, so a Squirrel install must use that same ID, or the window opens as a
 * second icon beside the pinned one.
 *
 * @param fallback - ID to use when the app isn't a Squirrel install on Windows (MSI, dev builds, other platforms).
 * @param execPath - Path of the running executable.
 * @param platform - The current platform.
 * @param exists - Checks whether a file exists.
 * @returns The ID to pass to `app.setAppUserModelId`.
 */
export function getHolonetAppUserModelId(
    fallback: string,
    execPath: string = process.execPath,
    platform: NodeJS.Platform = process.platform,
    exists: (file: string) => boolean = fs.existsSync,
): string {
    const rootDir = getSquirrelRootDir(execPath, platform, exists);
    if (!rootDir) return fallback;

    // Same format and space stripping as Squirrel's shortcut code
    const packageId = path.win32.basename(rootDir).replace(/ /g, "");
    const exeName = path.win32
        .basename(execPath)
        .replace(/\.exe$/i, "")
        .replace(/ /g, "");
    return `com.squirrel.${packageId}.${exeName}`;
}

/** The parts of a Windows shortcut that {@link fixHolonetTaskbarPins} reads. */
export interface PinnedShortcut {
    target: string;
    appUserModelId?: string;
}

/** The file and shell calls {@link fixHolonetTaskbarPins} needs, so tests can fake them. */
export interface TaskbarPinApi {
    listDir: (dir: string) => string[];
    readShortcut: (file: string) => PinnedShortcut;
    setShortcutAppUserModelId: (file: string, appUserModelId: string) => void;
}

/**
 * Gives Holonet's pinned taskbar shortcuts the ID the app runs with.
 *
 * A pin made by right-clicking the running window keeps the ID the window had at that moment, so pins made before
 * the app switched to the Squirrel ID still carry the old one (`cloud.trevors.holonet`) and the window keeps opening
 * as a second icon beside them. Squirrel's updater fixes the paths in pins on each update, but not their ID.
 *
 * @param appUserModelId - The ID the app runs with.
 * @param pinsDir - The folder Windows keeps taskbar pins in.
 * @param rootDir - The Squirrel install folder; only pins pointing inside it are changed.
 * @param api - File and shell calls.
 * @returns The pins that were changed.
 */
export function fixHolonetTaskbarPins(
    appUserModelId: string,
    pinsDir: string,
    rootDir: string,
    api: TaskbarPinApi,
): string[] {
    let names: string[];
    try {
        names = api.listDir(pinsDir);
    } catch {
        return []; // No pins folder
    }

    const prefix = rootDir.toLowerCase().replace(/\\+$/, "") + "\\";
    const fixed: string[] = [];
    for (const name of names) {
        if (!name.toLowerCase().endsWith(".lnk")) continue;
        const file = path.win32.join(pinsDir, name);
        try {
            const shortcut = api.readShortcut(file);
            const target = shortcut.target.replace(/%([^%]+)%/g, (match, name: string) => process.env[name] ?? match);
            if (!target.toLowerCase().startsWith(prefix)) continue;
            if (shortcut.appUserModelId === appUserModelId) continue;
            api.setShortcutAppUserModelId(file, appUserModelId);
            fixed.push(file);
        } catch (e) {
            console.warn(`Holonet: couldn't check taskbar pin ${file}`, e);
        }
    }
    return fixed;
}

/**
 * Runs {@link fixHolonetTaskbarPins} on a Squirrel install on Windows, with the real file and shell calls.
 *
 * @param appUserModelId - The ID the app runs with.
 */
export function setupHolonetTaskbarPins(appUserModelId: string): void {
    const rootDir = getSquirrelRootDir();
    if (!rootDir) return;

    const pinsDir = path.win32.join(
        app.getPath("appData"),
        "Microsoft",
        "Internet Explorer",
        "Quick Launch",
        "User Pinned",
        "TaskBar",
    );
    const fixed = fixHolonetTaskbarPins(appUserModelId, pinsDir, rootDir, {
        listDir: (dir) => fs.readdirSync(dir),
        readShortcut: (file) => shell.readShortcutLink(file),
        setShortcutAppUserModelId: (file, id) => {
            if (
                !shell.writeShortcutLink(file, "update", {
                    target: shell.readShortcutLink(file).target,
                    appUserModelId: id,
                })
            ) {
                throw new Error("writeShortcutLink failed");
            }
        },
    });
    if (fixed.length) console.log(`Holonet: set the taskbar ID on ${fixed.join(", ")}`);
}
