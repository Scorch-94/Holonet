/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { describe, it, expect } from "vitest";

import { rowRejectsDraggedRoom } from "./dragAndDrop";

describe("rowRejectsDraggedRoom", () => {
    it("takes a room from the same section", () => {
        expect(rowRejectsDraggedRoom("chats", { type: "room", isDm: false, sectionId: "chats", index: 2 })).toBe(false);
    });

    it("refuses a room from another section", () => {
        expect(rowRejectsDraggedRoom("chats", { type: "room", isDm: false, sectionId: "m.lowpriority" })).toBe(true);
    });

    it("refuses sections and drags without a section", () => {
        expect(rowRejectsDraggedRoom("chats", { type: "section", index: 1 })).toBe(true);
        expect(rowRejectsDraggedRoom(undefined, { type: "room", isDm: false })).toBe(true);
        expect(rowRejectsDraggedRoom("chats", undefined)).toBe(true);
    });
});
