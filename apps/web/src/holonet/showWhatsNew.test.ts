/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

import Modal from "../Modal";
import PlatformPeg from "../PlatformPeg";
import type BasePlatform from "../BasePlatform";
import { showWhatsNewIfUpdated } from "./showWhatsNew";
import { WHATS_NEW_SEEN_KEY } from "./whatsNew";
import { WhatsNewDialog } from "./WhatsNewDialog";

const CHANGELOG = "## Unreleased\n\n### Calls\n- Something new\n";

function mockVersion(version: string): void {
    vi.spyOn(PlatformPeg, "get").mockReturnValue({
        getAppVersion: () => Promise.resolve(version),
    } as unknown as BasePlatform);
}

describe("showWhatsNewIfUpdated", () => {
    beforeEach(() => {
        localStorage.clear();
        vi.spyOn(Modal, "createDialog").mockReturnValue({} as ReturnType<typeof Modal.createDialog>);
    });
    afterEach(() => vi.restoreAllMocks());

    it("opens the window after an update", async () => {
        localStorage.setItem(WHATS_NEW_SEEN_KEY, "2.57.0:abc");
        mockVersion("2.61.0");
        await showWhatsNewIfUpdated(CHANGELOG);
        expect(Modal.createDialog).toHaveBeenCalledWith(WhatsNewDialog, {
            whatsNew: {
                version: "2.61.0",
                groups: [{ title: "Calls", items: [{ text: "Something new", children: [] }] }],
            },
        });
    });

    it("doesn't open it twice for the same version", async () => {
        localStorage.setItem(WHATS_NEW_SEEN_KEY, "2.57.0:abc");
        mockVersion("2.61.0");
        await showWhatsNewIfUpdated(CHANGELOG);
        await showWhatsNewIfUpdated(CHANGELOG);
        expect(Modal.createDialog).toHaveBeenCalledTimes(1);
    });

    it("bundles the real Holonet changelog", async () => {
        localStorage.setItem(WHATS_NEW_SEEN_KEY, "2.0.0:abc");
        mockVersion("2.57.0");
        await showWhatsNewIfUpdated();
        expect(Modal.createDialog).toHaveBeenCalledTimes(1);
    });
});
