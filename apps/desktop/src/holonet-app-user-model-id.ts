/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import fs from "node:fs";
import path from "node:path";

/**
 * Picks the Windows App User Model ID for the running app.
 *
 * Windows groups a window under a pinned taskbar icon only when the window's ID matches the ID stored in the
 * shortcut that was pinned. Squirrel's installer makes the Start menu and desktop shortcuts with the ID
 * `com.squirrel.<package id>.<exe name>`, so a Squirrel install must use that same ID, or the window opens as a
 * second icon beside the pinned one. Squirrel installs to `<package id>\app-<version>\<exe>` next to `Update.exe`.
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
    if (platform !== "win32") return fallback;

    const appDir = path.win32.dirname(execPath);
    const rootDir = path.win32.dirname(appDir);
    if (!path.win32.basename(appDir).startsWith("app-")) return fallback;
    if (!exists(path.win32.join(rootDir, "Update.exe"))) return fallback;

    // Same format and space stripping as Squirrel's shortcut code
    const packageId = path.win32.basename(rootDir).replace(/ /g, "");
    const exeName = path.win32
        .basename(execPath)
        .replace(/\.exe$/i, "")
        .replace(/ /g, "");
    return `com.squirrel.${packageId}.${exeName}`;
}
