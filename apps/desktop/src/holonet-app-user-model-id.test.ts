/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { describe, expect, it, vi } from "vitest";

import { fixHolonetTaskbarPins, getHolonetAppUserModelId, type TaskbarPinApi } from "./holonet-app-user-model-id.js";

vi.mock("electron", () => ({ app: {}, shell: {} }));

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

describe("fixHolonetTaskbarPins", () => {
    const ID = "com.squirrel.holonet-desktop.Holonet";
    const PINS = "C:\\Users\\user\\AppData\\Roaming\\Microsoft\\Internet Explorer\\Quick Launch\\User Pinned\\TaskBar";
    const ROOT = "C:\\Users\\user\\AppData\\Local\\holonet-desktop";

    function fakeApi(pins: Record<string, { target: string; appUserModelId?: string }>): TaskbarPinApi {
        return {
            listDir: vi.fn(() => [...Object.keys(pins), "desktop.ini"]),
            readShortcut: vi.fn((file: string) => pins[file.slice(PINS.length + 1)]),
            setShortcutAppUserModelId: vi.fn(),
        };
    }

    it("gives Holonet pins with an old or missing ID the current one", () => {
        const api = fakeApi({
            "Holonet.lnk": { target: `${ROOT}\\Holonet.exe`, appUserModelId: "cloud.trevors.holonet" },
            "Holonet (2).lnk": { target: `${ROOT}\\app-2.110.0\\Holonet.exe` },
        });
        expect(fixHolonetTaskbarPins(ID, PINS, ROOT, api)).toEqual([
            `${PINS}\\Holonet.lnk`,
            `${PINS}\\Holonet (2).lnk`,
        ]);
        expect(api.setShortcutAppUserModelId).toHaveBeenCalledWith(`${PINS}\\Holonet.lnk`, ID);
        expect(api.setShortcutAppUserModelId).toHaveBeenCalledTimes(2);
    });

    it("leaves pins that already match, and other apps' pins, alone", () => {
        const api = fakeApi({
            "Holonet.lnk": { target: `${ROOT.toUpperCase()}\\Update.exe`, appUserModelId: ID },
            "Holonet Old.lnk": { target: `${ROOT}-old\\Holonet.exe` },
            "Edge.lnk": { target: "C:\\Program Files\\Microsoft\\Edge\\msedge.exe" },
        });
        expect(fixHolonetTaskbarPins(ID, PINS, ROOT, api)).toEqual([]);
        expect(api.setShortcutAppUserModelId).not.toHaveBeenCalled();
    });

    it("expands environment variables in the target", () => {
        vi.stubEnv("LOCALAPPDATA", "C:\\Users\\user\\AppData\\Local");
        const api = fakeApi({ "Holonet.lnk": { target: "%LOCALAPPDATA%\\holonet-desktop\\Holonet.exe" } });
        expect(fixHolonetTaskbarPins(ID, PINS, ROOT, api)).toEqual([`${PINS}\\Holonet.lnk`]);
        vi.unstubAllEnvs();
    });

    it("keeps going when a pin can't be read or written", () => {
        const api = fakeApi({
            "Broken.lnk": { target: `${ROOT}\\Holonet.exe` },
            "Holonet.lnk": { target: `${ROOT}\\Holonet.exe` },
        });
        vi.mocked(api.setShortcutAppUserModelId).mockImplementationOnce(() => {
            throw new Error("locked");
        });
        vi.spyOn(console, "warn").mockImplementation(() => {});
        expect(fixHolonetTaskbarPins(ID, PINS, ROOT, api)).toEqual([`${PINS}\\Holonet.lnk`]);
    });

    it("does nothing without a pins folder", () => {
        const api = fakeApi({});
        vi.mocked(api.listDir).mockImplementation(() => {
            throw new Error("ENOENT");
        });
        expect(fixHolonetTaskbarPins(ID, PINS, ROOT, api)).toEqual([]);
    });
});
