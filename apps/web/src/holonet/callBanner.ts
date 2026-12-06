/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { type MatrixClient, type Room } from "matrix-js-sdk/src/matrix";

import { mediaFromMxc } from "../customisations/Media";
import SettingsStore from "../settings/SettingsStore";
import { UserFriendlyError } from "../languageHandler";

/** Room state event holding the room's call banner (a GIF or image shown above the people in its call). */
export const CALL_BANNER_EVENT_TYPE = "cloud.trevors.holonet.call_banner";

/** Content of the call banner state event. An empty object means the banner was cleared. */
export interface CallBannerContent {
    /** mxc:// URL of the image */
    url?: string;
}

declare module "matrix-js-sdk/src/types" {
    export interface StateEvents {
        [CALL_BANNER_EVENT_TYPE]: CallBannerContent;
    }
}

/** Largest image accepted from a web link, to keep the room list light. */
export const MAX_BANNER_BYTES = 8 * 1024 * 1024;

/** Words that clear the banner when given to /callbanner. */
const CLEAR_WORDS = new Set(["clear", "off", "none", "remove"]);

/**
 * The HTTP URL of the room's call banner, if it has one.
 * Uses the full image rather than a thumbnail, because thumbnails of GIFs aren't animated.
 * @param room - The room.
 * @param client - The Matrix client, used to build the media URL.
 */
export function getCallBannerUrl(room: Room, client: MatrixClient): string | undefined {
    const content = room.currentState.getStateEvents(CALL_BANNER_EVENT_TYPE, "")?.getContent<CallBannerContent>();
    const mxc = content?.url;
    if (!mxc?.startsWith("mxc://") || SettingsStore.getValue("lowBandwidth")) return undefined;
    return mediaFromMxc(mxc, client).srcHttp ?? undefined;
}

/**
 * Sets or clears a room's call banner.
 * @param client - The Matrix client.
 * @param roomId - The room to change.
 * @param input - An mxc:// or https:// image URL, or "clear" to remove the banner.
 *   Web images are downloaded and uploaded to the homeserver, so the banner keeps working if the
 *   original link disappears.
 * @throws UserFriendlyError when the input isn't usable.
 */
export async function setCallBanner(client: MatrixClient, roomId: string, input: string): Promise<void> {
    const value = input.trim();
    if (CLEAR_WORDS.has(value.toLowerCase())) {
        await client.sendStateEvent(roomId, CALL_BANNER_EVENT_TYPE, {}, "");
        return;
    }
    if (value.startsWith("mxc://")) {
        await client.sendStateEvent(roomId, CALL_BANNER_EVENT_TYPE, { url: value }, "");
        return;
    }
    if (!value.startsWith("https://")) {
        throw new UserFriendlyError("slash_command|holonet_callbanner|usage");
    }

    let blob: Blob;
    try {
        const response = await fetch(value);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        blob = await response.blob();
    } catch (cause) {
        throw new UserFriendlyError("slash_command|holonet_callbanner|download_failed", { cause });
    }
    if (!blob.type.startsWith("image/")) {
        throw new UserFriendlyError("slash_command|holonet_callbanner|not_image");
    }
    if (blob.size > MAX_BANNER_BYTES) {
        throw new UserFriendlyError("slash_command|holonet_callbanner|too_large");
    }

    const { content_uri: url } = await client.uploadContent(blob, { type: blob.type });
    await client.sendStateEvent(roomId, CALL_BANNER_EVENT_TYPE, { url }, "");
}
