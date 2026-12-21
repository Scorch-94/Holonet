/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { describe, it, expect, vi } from "vitest";
import { MatrixEvent, type MatrixClient, type Room } from "matrix-js-sdk/src/matrix";

import { getRoomOrder, moveRoomInOrder, ROOM_ORDER_EVENT_TYPE, saveRoomOrder } from "./roomOrder";
import { ManualRoomSorter } from "./ManualRoomSorter";
import { SortingAlgorithm } from "../stores/room-list-v3/skip-list/sorters";

function clientWithOrder(content: unknown): MatrixClient {
    return {
        getAccountData: vi.fn((type: string) =>
            type === ROOM_ORDER_EVENT_TYPE && content !== undefined
                ? new MatrixEvent({ type, content: content as Record<string, unknown> })
                : undefined,
        ),
        setAccountData: vi.fn().mockResolvedValue({}),
    } as unknown as MatrixClient;
}

function room(roomId: string, name = roomId): Room {
    return { roomId, name } as Room;
}

describe("roomOrder", () => {
    describe("getRoomOrder", () => {
        it("is empty when the user never reordered a room", () => {
            expect(getRoomOrder(clientWithOrder(undefined))).toEqual([]);
        });

        it("returns the saved room ids", () => {
            expect(getRoomOrder(clientWithOrder({ rooms: ["!a", "!b"] }))).toEqual(["!a", "!b"]);
        });

        it("ignores malformed content", () => {
            expect(getRoomOrder(clientWithOrder({ rooms: "!a" }))).toEqual([]);
            expect(getRoomOrder(clientWithOrder({ rooms: ["!a", 3, null, "!b"] }))).toEqual(["!a", "!b"]);
        });
    });

    it("saves the order to account data", async () => {
        const client = clientWithOrder(undefined);
        await saveRoomOrder(client, ["!b", "!a"]);
        expect(client.setAccountData).toHaveBeenCalledWith(ROOM_ORDER_EVENT_TYPE, { rooms: ["!b", "!a"] });
    });

    describe("moveRoomInOrder", () => {
        const order = ["!a", "!b", "!c", "!d"];

        it("puts a room dragged upwards above the target", () => {
            expect(moveRoomInOrder(order, "!d", "!b")).toEqual(["!a", "!d", "!b", "!c"]);
        });

        it("puts a room dragged downwards below the target", () => {
            expect(moveRoomInOrder(order, "!a", "!c")).toEqual(["!b", "!c", "!a", "!d"]);
        });

        it("can move a room to the very top and bottom", () => {
            expect(moveRoomInOrder(order, "!c", "!a")).toEqual(["!c", "!a", "!b", "!d"]);
            expect(moveRoomInOrder(order, "!b", "!d")).toEqual(["!a", "!c", "!d", "!b"]);
        });

        it("leaves the order alone for unknown rooms or a drop on itself", () => {
            expect(moveRoomInOrder(order, "!x", "!a")).toBe(order);
            expect(moveRoomInOrder(order, "!a", "!x")).toBe(order);
            expect(moveRoomInOrder(order, "!a", "!a")).toBe(order);
        });
    });

    describe("ManualRoomSorter", () => {
        it("sorts rooms in the saved order", () => {
            const sorter = new ManualRoomSorter(["!c", "!a", "!b"]);
            const sorted = sorter.sort([room("!a"), room("!b"), room("!c")]);
            expect(sorted.map((r) => r.roomId)).toEqual(["!c", "!a", "!b"]);
        });

        it("puts rooms missing from the order last, A-Z", () => {
            const sorter = new ManualRoomSorter(["!b"]);
            const sorted = sorter.sort([room("!z", "Zebra"), room("!a", "Apple"), room("!b", "Bee")]);
            expect(sorted.map((r) => r.roomId)).toEqual(["!b", "!a", "!z"]);
        });

        it("reports the manual algorithm", () => {
            expect(new ManualRoomSorter([]).type).toBe(SortingAlgorithm.Manual);
        });
    });
});
