/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { type MatrixClient } from "matrix-js-sdk/src/matrix";
import { logger } from "matrix-js-sdk/src/logger";

/**
 * Account data holding your rotating profile pictures, so the set and the schedule follow you between devices
 * and every open copy of Holonet agrees on when the picture last changed.
 */
export const AVATAR_ROTATION_EVENT_TYPE = "cloud.trevors.holonet.avatar_rotation";

/** Most pictures a rotation can hold. */
export const MAX_ROTATION_PICTURES = 20;

/** The intervals you can pick, in minutes. */
export const ROTATION_INTERVALS = [15, 30, 60] as const;

/** One of {@link ROTATION_INTERVALS}. */
export type RotationInterval = (typeof ROTATION_INTERVALS)[number];

/** How often a running app checks whether the next picture is due. */
export const ROTATION_CHECK_MS = 60_000;

/** The account data content, as stored. */
export interface AvatarRotationContent {
    /** mxc URLs of the pictures, in rotation order. */
    pictures?: string[];
    /** Minutes between changes. */
    interval_minutes?: number;
    /** Whether the rotation is running. */
    enabled?: boolean;
    /** Index of the picture shown now. */
    index?: number;
    /** When the picture last changed, in ms since the epoch. */
    last_changed_ts?: number;
}

declare module "matrix-js-sdk/src/types" {
    export interface AccountDataEvents {
        [AVATAR_ROTATION_EVENT_TYPE]: AvatarRotationContent;
    }
}

/** A cleaned-up rotation, safe to use whatever was stored. */
export interface AvatarRotation {
    pictures: string[];
    intervalMinutes: RotationInterval;
    enabled: boolean;
    index: number;
    lastChangedTs: number;
}

/**
 * Reads stored rotation content, dropping anything malformed.
 * @param content - The account data content, if any.
 */
export function readRotation(content: AvatarRotationContent | undefined): AvatarRotation {
    const pictures = Array.isArray(content?.pictures)
        ? [...new Set(content.pictures.filter((p) => typeof p === "string" && p.startsWith("mxc://")))].slice(
              0,
              MAX_ROTATION_PICTURES,
          )
        : [];
    const intervalMinutes = (ROTATION_INTERVALS as readonly number[]).includes(content?.interval_minutes ?? NaN)
        ? (content!.interval_minutes as RotationInterval)
        : 30;
    const index = Number.isInteger(content?.index) && content!.index! >= 0 ? content!.index! : 0;
    const lastChangedTs = typeof content?.last_changed_ts === "number" ? content.last_changed_ts : 0;
    return { pictures, intervalMinutes, enabled: content?.enabled === true, index, lastChangedTs };
}

function toContent(rotation: AvatarRotation): AvatarRotationContent {
    return {
        pictures: rotation.pictures,
        interval_minutes: rotation.intervalMinutes,
        enabled: rotation.enabled,
        index: rotation.index,
        last_changed_ts: rotation.lastChangedTs,
    };
}

/**
 * Works out the next picture, if one is due.
 * @param rotation - The current rotation.
 * @param now - The time now, in ms since the epoch.
 * @returns The index of the picture to show next, or null if nothing should change yet.
 */
export function dueIndex(rotation: AvatarRotation, now: number): number | null {
    if (!rotation.enabled || rotation.pictures.length < 2) return null;
    if (now < rotation.lastChangedTs + rotation.intervalMinutes * 60_000) return null;
    return (rotation.index + 1) % rotation.pictures.length;
}

function current(cli: MatrixClient): AvatarRotation {
    return readRotation(cli.getAccountData(AVATAR_ROTATION_EVENT_TYPE)?.getContent<AvatarRotationContent>());
}

async function save(cli: MatrixClient, rotation: AvatarRotation): Promise<void> {
    await cli.setAccountData(AVATAR_ROTATION_EVENT_TYPE, toContent(rotation));
}

/**
 * Sets your profile picture to the next one in the rotation if it's due.
 * @param cli - The Matrix client.
 * @param now - The time now, in ms since the epoch.
 * @returns True if the picture changed.
 */
export async function rotateAvatarIfDue(cli: MatrixClient, now = Date.now()): Promise<boolean> {
    const rotation = current(cli);
    const next = dueIndex(rotation, now);
    if (next === null) return false;

    // Save the schedule first, so another open copy of Holonet sees it and doesn't change the picture too.
    await save(cli, { ...rotation, index: next, lastChangedTs: now });
    await cli.setAvatarUrl(rotation.pictures[next]);
    return true;
}

/**
 * Checks now and every minute while the app is open, and changes your profile picture when the next one is due.
 * @returns A function that stops checking.
 */
export function startAvatarRotation(cli: MatrixClient): () => void {
    let busy = false;
    const check = async (): Promise<void> => {
        if (busy) return;
        busy = true;
        try {
            await rotateAvatarIfDue(cli);
        } catch (e) {
            logger.warn("Holonet: couldn't rotate profile picture", e);
        } finally {
            busy = false;
        }
    };
    void check();
    const timer = setInterval(() => void check(), ROTATION_CHECK_MS);
    return () => clearInterval(timer);
}

/**
 * Adds pictures to the end of the rotation, up to {@link MAX_ROTATION_PICTURES}.
 * @param cli - The Matrix client.
 * @param mxcs - mxc URLs of the pictures to add.
 */
export async function addRotationPictures(cli: MatrixClient, mxcs: string[]): Promise<void> {
    const rotation = current(cli);
    const pictures = [...new Set([...rotation.pictures, ...mxcs])].slice(0, MAX_ROTATION_PICTURES);
    await save(cli, { ...rotation, pictures });
}

/**
 * Takes a picture out of the rotation. Turns the rotation off once fewer than two pictures are left.
 * @param cli - The Matrix client.
 * @param mxc - mxc URL of the picture to remove.
 */
export async function removeRotationPicture(cli: MatrixClient, mxc: string): Promise<void> {
    const rotation = current(cli);
    const removedAt = rotation.pictures.indexOf(mxc);
    if (removedAt < 0) return;
    const pictures = rotation.pictures.filter((p) => p !== mxc);
    // Keep pointing at the picture shown now, so the next change carries on in order.
    let index = removedAt < rotation.index ? rotation.index - 1 : rotation.index;
    if (index >= pictures.length) index = Math.max(pictures.length - 1, 0);
    await save(cli, { ...rotation, pictures, index, enabled: rotation.enabled && pictures.length >= 2 });
}

/**
 * Changes how often the picture changes. The new interval counts from the last change.
 * @param cli - The Matrix client.
 * @param intervalMinutes - Minutes between changes.
 */
export async function setRotationInterval(cli: MatrixClient, intervalMinutes: RotationInterval): Promise<void> {
    await save(cli, { ...current(cli), intervalMinutes });
}

/**
 * Turns the rotation on or off. Turning it on shows the first picture straight away and starts the timer from now.
 * @param cli - The Matrix client.
 * @param enabled - True to turn it on.
 * @param now - The time now, in ms since the epoch.
 */
export async function setRotationEnabled(cli: MatrixClient, enabled: boolean, now = Date.now()): Promise<void> {
    const rotation = current(cli);
    if (!enabled) {
        await save(cli, { ...rotation, enabled: false });
        return;
    }
    if (rotation.pictures.length < 2) return;
    await save(cli, { ...rotation, enabled: true, index: 0, lastChangedTs: now });
    await cli.setAvatarUrl(rotation.pictures[0]);
}
