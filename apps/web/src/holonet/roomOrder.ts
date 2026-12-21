/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import type { MatrixClient } from "matrix-js-sdk/src/matrix";

/**
 * Account data holding the order the user dragged their rooms into, so the "Custom order" sort
 * is the same on every device: `{ rooms: ["!roomA", "!roomB", ...] }`, top to bottom.
 */
export const ROOM_ORDER_EVENT_TYPE = "cloud.trevors.holonet.room_order";

/** Content of the {@link ROOM_ORDER_EVENT_TYPE} account data. */
interface RoomOrderContent {
    /** Room ids, top to bottom. Typed loosely because account data can hold anything. */
    rooms?: unknown;
}

declare module "matrix-js-sdk/src/types" {
    export interface AccountDataEvents {
        [ROOM_ORDER_EVENT_TYPE]: RoomOrderContent;
    }
}

/**
 * The room ids in the user's custom order, top to bottom. Empty when they never reordered a room.
 * @param client - The Matrix client.
 */
export function getRoomOrder(client: MatrixClient): string[] {
    const rooms = client.getAccountData(ROOM_ORDER_EVENT_TYPE)?.getContent()?.rooms;
    if (!Array.isArray(rooms)) return [];
    return rooms.filter((id): id is string => typeof id === "string");
}

/**
 * Saves the user's custom room order to their account.
 * @param client - The Matrix client.
 * @param rooms - The room ids, top to bottom.
 */
export async function saveRoomOrder(client: MatrixClient, rooms: string[]): Promise<void> {
    await client.setAccountData(ROOM_ORDER_EVENT_TYPE, { rooms });
}

/**
 * Moves a room next to another one in a list of room ids, the way a drop in the room list does:
 * a room dragged upwards lands above the target, a room dragged downwards lands below it.
 * @param order - The room ids, top to bottom, as currently shown.
 * @param roomId - The room being moved.
 * @param targetRoomId - The room it was dropped on.
 * @returns A new list, or `order` itself when either room is missing or they are the same room.
 */
export function moveRoomInOrder(order: string[], roomId: string, targetRoomId: string): string[] {
    const fromIndex = order.indexOf(roomId);
    const toIndex = order.indexOf(targetRoomId);
    if (fromIndex === -1 || toIndex === -1 || roomId === targetRoomId) return order;

    const result = order.filter((id) => id !== roomId);
    const targetIndex = result.indexOf(targetRoomId);
    result.splice(fromIndex > toIndex ? targetIndex : targetIndex + 1, 0, roomId);
    return result;
}
