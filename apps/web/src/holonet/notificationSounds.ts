/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

/**
 * Notification sounds.
 *
 * Everyone can pick the sound new messages make, in Settings > Notifications: Element's own sound (the default), one
 * of the sounds bundled with Holonet, or a sound file of their own. The choice is saved in account data, so it
 * follows them to every device. A sound picked for one room in that room's settings still wins over this.
 *
 * The bundled sounds are made by holonet/scripts/make_notification_sounds.py (no outside samples) and live in
 * res/media/holonet/.
 */

import { type MatrixClient } from "matrix-js-sdk/src/matrix";

import { mediaFromMxc } from "../customisations/Media";

/** Account data holding the notification sound you picked. */
export const NOTIFICATION_SOUND_EVENT_TYPE = "cloud.trevors.holonet.notification_sound";

/** The sounds bundled with Holonet, in the order the settings list them. */
export const BUNDLED_NOTIFICATION_SOUNDS = ["chime", "ping", "droplet", "comlink", "pluck"] as const;

/** One of {@link BUNDLED_NOTIFICATION_SOUNDS}. */
export type BundledNotificationSoundId = (typeof BUNDLED_NOTIFICATION_SOUNDS)[number];

/** Element's own message sound. */
export const CLASSIC_NOTIFICATION_SOUND = "classic";

/** A sound file of your own, uploaded to the homeserver. */
export const CUSTOM_NOTIFICATION_SOUND = "custom";

/** The largest sound file of your own that can be used: notification sounds should be short. */
export const MAX_CUSTOM_NOTIFICATION_SOUND_BYTES = 2 * 1024 * 1024;

/** What's saved in {@link NOTIFICATION_SOUND_EVENT_TYPE}. */
export interface NotificationSoundChoice {
    /** "classic", "custom" or a bundled sound's id. */
    sound?: string;
    /** For "custom": the uploaded file's mxc:// URL. */
    url?: string;
    /** For "custom": the file's name, shown in settings. */
    name?: string;
}

declare module "matrix-js-sdk/src/types" {
    export interface AccountDataEvents {
        [NOTIFICATION_SOUND_EVENT_TYPE]: NotificationSoundChoice;
    }
}

/**
 * Whether this is one of the bundled sounds' ids.
 * @param id - A value from account data, so anything.
 */
export function isBundledNotificationSound(id: unknown): id is BundledNotificationSoundId {
    return BUNDLED_NOTIFICATION_SOUNDS.includes(id as BundledNotificationSoundId);
}

/**
 * Where a bundled sound is served from, relative to the app.
 * @param id - The sound.
 */
export function bundledNotificationSoundUrl(id: BundledNotificationSoundId): string {
    return `media/holonet/notification-${id}.mp3`;
}

/**
 * The notification sound you picked, as saved. Anything unknown or broken reads as the classic sound. The last file of
 * your own is kept after picking another sound, so you can go back to it without uploading it again.
 * @param client - The Matrix client.
 */
export function getNotificationSoundChoice(client: MatrixClient): NotificationSoundChoice {
    const content = client.getAccountData(NOTIFICATION_SOUND_EVENT_TYPE)?.getContent<NotificationSoundChoice>();
    const file: NotificationSoundChoice =
        typeof content?.url === "string" && content.url.startsWith("mxc://")
            ? { url: content.url, name: typeof content.name === "string" ? content.name : undefined }
            : {};
    if (isBundledNotificationSound(content?.sound)) return { ...file, sound: content.sound };
    if (content?.sound === CUSTOM_NOTIFICATION_SOUND && file.url) return { ...file, sound: CUSTOM_NOTIFICATION_SOUND };
    return { ...file, sound: CLASSIC_NOTIFICATION_SOUND };
}

/**
 * The URL of the sound to play for a new message, or null for Element's own sound.
 * @param client - The Matrix client.
 */
export function notificationSoundUrl(client: MatrixClient): string | null {
    const choice = getNotificationSoundChoice(client);
    if (isBundledNotificationSound(choice.sound)) return bundledNotificationSoundUrl(choice.sound);
    if (choice.sound === CUSTOM_NOTIFICATION_SOUND && choice.url) return customNotificationSoundUrl(client, choice.url);
    return null;
}

/**
 * Where an uploaded sound file is downloaded from.
 * @param client - The Matrix client.
 * @param mxc - The file's mxc:// URL.
 */
export function customNotificationSoundUrl(client: MatrixClient, mxc: string): string | null {
    return mediaFromMxc(mxc, client).srcHttp;
}

/**
 * Saves your notification sound: the classic sound, a bundled one, or the file of your own you uploaded last.
 * @param client - The Matrix client.
 * @param id - "classic", "custom" or a bundled sound's id.
 */
export async function setNotificationSound(
    client: MatrixClient,
    id: BundledNotificationSoundId | typeof CLASSIC_NOTIFICATION_SOUND | typeof CUSTOM_NOTIFICATION_SOUND,
): Promise<void> {
    const { url, name } = getNotificationSoundChoice(client);
    if (id === CUSTOM_NOTIFICATION_SOUND && !url) throw new Error("No sound file of your own to go back to");
    await client.setAccountData(NOTIFICATION_SOUND_EVENT_TYPE, { sound: id, url, name });
}

/**
 * Uploads a sound file of your own and saves it as your notification sound.
 * @param client - The Matrix client.
 * @param file - The sound file.
 */
export async function setCustomNotificationSound(client: MatrixClient, file: File): Promise<void> {
    // Browsers sometimes call an .ogg sound file video/ogg.
    const type = file.type === "video/ogg" ? "audio/ogg" : file.type;
    const { content_uri: url } = await client.uploadContent(file, { type });
    await client.setAccountData(NOTIFICATION_SOUND_EVENT_TYPE, {
        sound: CUSTOM_NOTIFICATION_SOUND,
        url,
        name: file.name,
    });
}
