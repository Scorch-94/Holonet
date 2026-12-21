/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import type { Room } from "matrix-js-sdk/src/matrix";
import { type Sorter, SortingAlgorithm } from "../stores/room-list-v3/skip-list/sorters";

/**
 * Holonet: sorts rooms in the order the user dragged them into ("Custom order").
 * Rooms that aren't in that order yet, such as rooms joined since, go after the ordered ones, A-Z.
 */
export class ManualRoomSorter implements Sorter {
    private readonly positions: Map<string, number>;
    private readonly collator = new Intl.Collator();

    /**
     * @param order - The room ids, top to bottom.
     */
    public constructor(order: string[]) {
        this.positions = new Map(order.map((roomId, index) => [roomId, index]));
    }

    public sort(rooms: Room[]): Room[] {
        return [...rooms].sort((a, b) => this.comparator(a, b));
    }

    public comparator(roomA: Room, roomB: Room): number {
        const positionA = this.positions.get(roomA.roomId) ?? Infinity;
        const positionB = this.positions.get(roomB.roomId) ?? Infinity;
        if (positionA !== positionB) return positionA < positionB ? -1 : 1;
        return this.collator.compare(roomA.name, roomB.name);
    }

    public get type(): SortingAlgorithm.Manual {
        return SortingAlgorithm.Manual;
    }
}
