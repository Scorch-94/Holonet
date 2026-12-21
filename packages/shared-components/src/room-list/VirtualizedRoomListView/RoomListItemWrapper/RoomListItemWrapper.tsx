/*
 * Copyright 2026 Element Creations Ltd.
 *
 * SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
 * Please see LICENSE files in the repository root for full details.
 */

import React, { memo, type JSX } from "react";
import { useDraggable, useDragOperation, useDroppable } from "@dnd-kit/react";
import { Feedback } from "@dnd-kit/dom";
import { RestrictToVerticalAxis } from "@dnd-kit/abstract/modifiers";
import { useMergeRefs } from "react-merge-refs";

import { RoomListItemView, type RoomListItemViewProps } from "./RoomListItemView";
import { getItemAccessibleProps } from "../../../core/VirtualizedList";
import { useViewModel } from "../../../core/viewmodel";
import { isRoomDragData, type RoomDragData, type RoomListDragData, rowRejectsDraggedRoom } from "../dragAndDrop";
import { CallParticipantsView } from "./CallParticipantsView";

export interface RoomListItemWrapperProps extends RoomListItemViewProps {
    /** Index of this room in the list */
    roomIndex: number;
    /** Index of this room in its section */
    roomIndexInSection: number;
    /** Total number of rooms in the list */
    roomCount: number;
    /** Whether the room list is displayed as a flat list */
    isInFlatList: boolean;
    /** Holonet: id of the section the room is in, so rooms of the same section can be dropped on it */
    sectionId?: string;
}

/**
 * Wraps RoomListItemView with the correct accessibility and drag-and-drop props
 * based on whether the list is flat (listbox) or grouped (treegrid).
 */
export const RoomListItemWrapper = memo(function RoomListItemWrapper({
    roomIndex,
    roomCount,
    roomIndexInSection,
    isInFlatList,
    sectionId,
    ...rest
}: RoomListItemWrapperProps): JSX.Element {
    if (isInFlatList) {
        return (
            <>
                <RoomListItemView {...rest} {...getItemAccessibleProps("listbox", roomIndex, roomCount)} />
                <RoomCallParticipants vm={rest.vm} />
            </>
        );
    }

    const isFirstInSection = roomIndexInSection === 0;
    return (
        <div {...getItemAccessibleProps("treegrid", roomIndex, roomIndexInSection)}>
            <div role="gridcell" aria-selected={rest.isSelected}>
                <DraggableWrapper
                    {...rest}
                    sectionId={sectionId}
                    roomIndex={roomIndex}
                    onKeyDown={(e) => {
                        if (e.code === "ArrowLeft" && isFirstInSection) {
                            // Move focus to the section header
                            e.preventDefault();
                            e.stopPropagation();
                            e.currentTarget.dispatchEvent(
                                new KeyboardEvent("keydown", {
                                    code: "ArrowUp",
                                    key: "ArrowUp",
                                    bubbles: true,
                                }),
                            );
                        }
                    }}
                />
                <RoomCallParticipants vm={rest.vm} />
            </div>
        </div>
    );
});

/** Holonet: lists the people in the room's call under the room, like a voice channel. */
function RoomCallParticipants({ vm }: Pick<RoomListItemViewProps, "vm">): JSX.Element | null {
    const { callParticipants, callBannerUrl } = useViewModel(vm);
    if (!callParticipants?.length) return null;
    return <CallParticipantsView participants={callParticipants} bannerUrl={callBannerUrl} />;
}

/** Props of {@link DraggableWrapper}. */
interface DraggableWrapperProps extends RoomListItemViewProps {
    /** Holonet: id of the section the room is in */
    sectionId?: string;
    /** Holonet: index of the room in the whole list */
    roomIndex: number;
}

/**
 * Wraps RoomListItemView with the drag-and-drop functionality. This is only used for treegrid mode, as flat list items are not draggable.
 * Holonet: the room is also a drop target for the other rooms of its section, to reorder them.
 */
function DraggableWrapper({ sectionId, roomIndex, ...props }: DraggableWrapperProps): JSX.Element {
    const item = useViewModel(props.vm);
    const {
        ref: draggableRef,
        handleRef,
        isDragSource,
    } = useDraggable<RoomDragData>({
        id: item.id,
        data: { type: "room", isDm: item.isDm, sectionId, index: roomIndex },
        // We clone the item in the dnd overlay to avoid putting a hole in the list
        plugins: [Feedback.configure({ feedback: "clone" })],
        modifiers: [RestrictToVerticalAxis],
        disabled: !item.canChangeSection,
    });

    const { source } = useDragOperation<RoomListDragData>();
    const { ref: droppableRef, isDropTarget } = useDroppable<RoomDragData>({
        id: item.id,
        data: { type: "room", isDm: item.isDm, sectionId, index: roomIndex },
        disabled: isDragSource || rowRejectsDraggedRoom(sectionId, source?.data),
    });
    // The line goes on the side the room will land: above when it comes from below, and the other way round
    const sourceIndex = isDropTarget && isRoomDragData(source?.data) ? source.data.index : undefined;
    const dropPosition = sourceIndex === undefined ? undefined : sourceIndex > roomIndex ? "top" : "bottom";

    const dndRef = useMergeRefs([draggableRef, handleRef, droppableRef]);
    // Only wire up the draggable refs when the room can be dragged, otherwise dndkit puts incorrect
    // and misleading a11y attributes on the item (aria-disabled=true and aria-draggable=false)
    return (
        <RoomListItemView
            {...props}
            ref={item.canChangeSection ? dndRef : undefined}
            isDragSource={isDragSource}
            dropPosition={dropPosition}
        />
    );
}
