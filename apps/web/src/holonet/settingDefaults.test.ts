/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { describe, expect, it } from "vitest";
import { MatrixEvent } from "matrix-js-sdk/src/matrix";

import SettingsStore from "../settings/SettingsStore";
import shouldHideEvent from "../shouldHideEvent";

function memberEvent(prev: Record<string, string>, next: Record<string, string>): MatrixEvent {
    return new MatrixEvent({
        type: "m.room.member",
        room_id: "!room:trevors.cloud",
        sender: "@aveo:trevors.cloud",
        state_key: "@aveo:trevors.cloud",
        content: { membership: "join", ...next },
        unsigned: { prev_content: { membership: "join", ...prev } },
    });
}

describe("Holonet timeline setting defaults", () => {
    it("hides profile picture changes by default", () => {
        expect(SettingsStore.getDefaultValue("showAvatarChanges")).toBe(false);
        expect(shouldHideEvent(memberEvent({}, { avatar_url: "mxc://trevors.cloud/new" }))).toBe(true);
    });

    it("still shows name changes, joins and leaves", () => {
        expect(SettingsStore.getDefaultValue("showDisplaynameChanges")).toBe(true);
        expect(SettingsStore.getDefaultValue("showJoinLeaves")).toBe(true);
        expect(shouldHideEvent(memberEvent({ displayname: "aveo" }, { displayname: "Aveo" }))).toBe(false);
    });
});
