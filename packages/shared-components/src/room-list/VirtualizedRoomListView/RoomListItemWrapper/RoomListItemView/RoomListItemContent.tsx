/*
 * Copyright 2026 Element Creations Ltd.
 *
 * SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
 * Please see LICENSE files in the repository root for full details.
 */

import React, { type JSX, memo, type ReactNode } from "react";
import { IconButton, Text, Tooltip } from "@vector-im/compound-web";
import { VoiceCallSolidIcon } from "@vector-im/compound-design-tokens/assets/web/icons";
import classNames from "classnames";

import { Flex } from "../../../../core/utils/Flex";
import { _t } from "../../../../core/i18n/i18n";
import { useViewModel } from "../../../../core/viewmodel";
import { NotificationDecoration } from "./NotificationDecoration";
import { RoomListItemHoverMenu } from "./RoomListItemHoverMenu";
import { type Room, type RoomListItemViewModel, type StartCallState } from "./RoomListItemView";
import styles from "./RoomListItemView.module.css";

/**
 * Props for {@link RoomListItemContent}.
 */
export interface RoomListItemContentProps {
    /** The room item view model */
    vm: RoomListItemViewModel;
    /** Function to render the room avatar */
    renderAvatar: (room: Room) => ReactNode;
    /** Whether the item is being dragged */
    isDragging?: boolean;
    /** Whether to mount the hover menu, which the row reveals on hover, keyboard focus or an open menu */
    showHoverMenu?: boolean;
    /** Reports each hover menu popover opening and closing to the row */
    onMenuOpenChange?: (open: boolean) => void;
}

/**
 * Holonet: what the start call button says: what it does, or why it can't be used.
 */
function getStartCallLabel(state: StartCallState): string {
    switch (state) {
        case "available":
            return _t("room_list|start_call");
        case "in_call":
            return _t("room_list|start_call_in_call");
        case "no_permission":
            return _t("room_list|start_call_no_permission");
    }
}

/**
 * The inner content of a room list item: avatar, room name, message preview,
 * hover menu and notification decoration. Used both inside the full
 * {@link RoomListItemView} and inside the drag overlay.
 */
export const RoomListItemContent = memo(function RoomListItemContent({
    vm,
    renderAvatar,
    isDragging = false,
    showHoverMenu = false,
    onMenuOpenChange,
}: RoomListItemContentProps): JSX.Element {
    const item = useViewModel(vm);
    // Holonet: a room with a call going on shows a phone that joins the call. It stays visible on hover,
    // unlike the rest of the notification decoration, so that it can be clicked.
    const hasCall = !!item.notification.callType;
    const onJoinCall = (e: React.MouseEvent): void => {
        // Don't also open the room through the row's own click
        e.stopPropagation();
        vm.onJoinCall();
    };
    // Holonet: without a call, the same spot shows a phone that starts one while the row is hovered
    const startCallState = hasCall ? undefined : item.startCallState;
    const onStartCall = (e: React.MouseEvent): void => {
        e.stopPropagation();
        if (startCallState === "available") vm.onStartCall();
    };

    return (
        <Flex
            className={classNames(styles.container, {
                [styles.dragging]: isDragging,
            })}
            gap="var(--cpd-space-3x)"
            align="center"
        >
            {renderAvatar(item.room)}
            <Flex className={styles.content} gap="var(--cpd-space-2x)" align="center" justify="space-between">
                {/* We truncate the room name when too long. Holonet: no title with the full name, so hovering only
                    shows the room description bar */}
                <div className={styles.ellipsis}>
                    <div className={styles.roomName} data-testid="room-name">
                        {item.name}
                        {item.userStatus && (
                            <Tooltip description={item.userStatus.text} maxWidth="30ch" maxLines={1}>
                                <Text as="span" className={styles.userStatusEmoji}>
                                    {item.userStatus.emoji}
                                </Text>
                            </Tooltip>
                        )}
                    </div>

                    {item.messagePreview && (
                        <Text as="div" size="sm" className={styles.ellipsis} title={item.messagePreview}>
                            {item.messagePreview}
                        </Text>
                    )}
                </div>
                {!isDragging && showHoverMenu && (item.showMoreOptionsMenu || item.showNotificationMenu) && (
                    <RoomListItemHoverMenu
                        showMoreOptionsMenu={item.showMoreOptionsMenu}
                        showNotificationMenu={item.showNotificationMenu}
                        vm={vm}
                        onMenuOpenChange={onMenuOpenChange}
                    />
                )}

                {/* aria-hidden because we summarise the unread count/notification status in a11yLabel */}
                <div className={styles.notificationDecoration} aria-hidden={true}>
                    <NotificationDecoration
                        {...item.notification}
                        callType={hasCall ? undefined : item.notification.callType}
                    />
                </div>

                {/* Holonet: the phone comes last so it stays in the same spot whether or not the row is hovered */}
                {hasCall && !isDragging && (
                    <Tooltip label={_t("room_list|join_call")}>
                        <IconButton
                            className={classNames(styles.joinCallButton, styles.activeCallButton)}
                            size="24px"
                            onClick={onJoinCall}
                            aria-label={_t("room_list|join_call")}
                            data-testid="room-list-item-join-call"
                        >
                            <VoiceCallSolidIcon color="var(--cpd-color-icon-accent-primary)" />
                        </IconButton>
                    </Tooltip>
                )}
                {startCallState && showHoverMenu && !isDragging && (
                    <Tooltip label={getStartCallLabel(startCallState)}>
                        <IconButton
                            className={classNames(styles.joinCallButton, styles.startCallButton)}
                            size="24px"
                            onClick={onStartCall}
                            // Not `disabled`, which would drop onClick and let the click open the room
                            aria-disabled={startCallState !== "available"}
                            aria-label={getStartCallLabel(startCallState)}
                            data-testid="room-list-item-start-call"
                        >
                            <VoiceCallSolidIcon />
                        </IconButton>
                    </Tooltip>
                )}
            </Flex>
        </Flex>
    );
});
