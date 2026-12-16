/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useContext } from "react";
import classNames from "classnames";
import { type IEventRelation, type MatrixEvent, type Room } from "matrix-js-sdk/src/matrix";
import { logger } from "matrix-js-sdk/src/logger";

import { _t } from "../../../languageHandler";
import ContextMenu, { aboveLeftOf, type MenuProps, useContextMenu } from "../../structures/ContextMenu";
import { CollapsibleButton, OverflowMenuContext } from "./CollapsibleButton";
import { HolonetGifPicker } from "./HolonetGifPicker";
import { downloadGif, getGifApiKey, type HolonetGif } from "../../../holonet/gifSearch";
import ContentMessages from "../../../ContentMessages";
import MatrixClientContext from "../../../contexts/MatrixClientContext";
import { useScopedRoomContext } from "../../../contexts/ScopedRoomContext";
import { doMaybeLocalRoomAction } from "../../../utils/local-room";
import dis from "../../../dispatcher/dispatcher";
import Modal from "../../../Modal";
import ErrorDialog from "../dialogs/ErrorDialog";

interface Props {
    /** The room the GIF is sent to. */
    room: Room;
    /** Thread the composer is in, if any. */
    relation?: IEventRelation;
    /** Message being replied to, if any. */
    replyToEvent?: MatrixEvent;
    menuPosition?: MenuProps;
}

/** The word "GIF" in a rounded box, as compound has no GIF icon. */
function GifIcon(): JSX.Element {
    return (
        <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="none">
            <rect x="2.5" y="5.5" width="19" height="13" rx="3" stroke="currentColor" strokeWidth="1.8" />
            <text
                x="12"
                y="15.1"
                textAnchor="middle"
                fontSize="7.5"
                fontWeight="700"
                fontFamily="Inter, sans-serif"
                fill="currentColor"
            >
                GIF
            </text>
        </svg>
    );
}

/**
 * Composer button that opens the GIF picker. The picked GIF is downloaded and sent to the room as an image, the same
 * way an uploaded GIF would be. Hidden when no KLIPY key is configured (`holonet_gif_api_key`).
 */
export function HolonetGifButton({ room, relation, replyToEvent, menuPosition }: Props): JSX.Element | null {
    const client = useContext(MatrixClientContext);
    const overflowMenuCloser = useContext(OverflowMenuContext);
    const { timelineRenderingType } = useScopedRoomContext("timelineRenderingType");
    const [menuDisplayed, button, openMenu, closeMenu] = useContextMenu();
    const apiKey = getGifApiKey();
    if (!apiKey) return null;

    const onFinished = (): void => {
        closeMenu();
        overflowMenuCloser?.();
    };

    const onChoose = async (gif: HolonetGif): Promise<void> => {
        onFinished();
        // Clear the reply straight away, as an upload does, so the composer is ready for the next message.
        if (replyToEvent) {
            dis.dispatch({ action: "reply_to_event", event: null, context: timelineRenderingType });
        }
        try {
            const file = await downloadGif(gif);
            await doMaybeLocalRoomAction(
                room.roomId,
                (roomId) =>
                    ContentMessages.sharedInstance().sendContentToRoom(file, roomId, relation, client, replyToEvent),
                client,
            );
        } catch (e) {
            logger.warn("Holonet: couldn't send GIF", e);
            Modal.createDialog(ErrorDialog, {
                title: _t("holonet_gifs|send_failed_title"),
                description: _t("holonet_gifs|send_failed_description"),
            });
        }
    };

    let contextMenu: React.ReactElement | null = null;
    if (menuDisplayed && button.current) {
        const position = menuPosition ?? aboveLeftOf(button.current.getBoundingClientRect());
        contextMenu = (
            <ContextMenu {...position} onFinished={onFinished} managed={false} focusLock>
                <HolonetGifPicker apiKey={apiKey} onChoose={onChoose} />
            </ContextMenu>
        );
    }

    return (
        <>
            <CollapsibleButton
                className={classNames("mx_MessageComposer_button", "mx_HolonetGifButton", {
                    mx_HolonetGifButton_highlight: menuDisplayed,
                })}
                onClick={openMenu}
                title={_t("holonet_gifs|button")}
                inputRef={button}
            >
                <GifIcon />
            </CollapsibleButton>
            {contextMenu}
        </>
    );
}
