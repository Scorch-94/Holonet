/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { describe, expect, it, vi } from "vitest";

import { getHolonetAppUserModelId } from "./holonet-app-user-model-id.js";

const SQUIRREL_EXE = "C:\\Users\\user\\AppData\\Local\\holonet-desktop\\app-2.50.0\\Holonet.exe";

describe("getHolonetAppUserModelId", () => {
    it("matches the ID Squirrel gives its shortcuts", () => {
        const exists = vi.fn(() => true);
        expect(getHolonetAppUserModelId("cloud.trevors.holonet", SQUIRREL_EXE, "win32", exists)).toBe(
            "com.squirrel.holonet-desktop.Holonet",
        );
        expect(exists).toHaveBeenCalledWith("C:\\Users\\user\\AppData\\Local\\holonet-desktop\\Update.exe");
    });

    it("strips spaces like Squirrel does", () => {
        const exe = "C:\\Local\\my app\\app-1.0.0\\My App.exe";
        expect(getHolonetAppUserModelId("x", exe, "win32", () => true)).toBe("com.squirrel.myapp.MyApp");
    });

    it("uses the fallback when Update.exe is missing", () => {
        expect(getHolonetAppUserModelId("cloud.trevors.holonet", SQUIRREL_EXE, "win32", () => false)).toBe(
            "cloud.trevors.holonet",
        );
    });

    it("uses the fallback outside a Squirrel app- folder", () => {
        const exe = "C:\\Program Files\\Holonet\\Holonet.exe";
        expect(getHolonetAppUserModelId("cloud.trevors.holonet", exe, "win32", () => true)).toBe(
            "cloud.trevors.holonet",
        );
    });

    it("uses the fallback on other platforms", () => {
        expect(getHolonetAppUserModelId("cloud.trevors.holonet", "/usr/bin/holonet", "linux", () => true)).toBe(
            "cloud.trevors.holonet",
        );
    });
});
