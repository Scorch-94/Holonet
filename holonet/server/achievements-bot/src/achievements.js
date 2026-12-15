/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// Pure achievement logic, kept apart from the Matrix client so it can be tested on its own.

import { readFileSync } from "node:fs";

/**
 * @typedef {{ id: string, stat: string, threshold: number, tier: string }} AchievementDefinition
 * @typedef {{ stats: Record<string, number>, unlocked: Record<string, number> }} AchievementRecord
 */

/** @type {{ stateEventType: string, achievements: AchievementDefinition[] }} */
export const DEFINITIONS = JSON.parse(readFileSync(new URL("../achievements.json", import.meta.url), "utf8"));

/**
 * Whether a decrypted m.room.message event is a GIF someone sent.
 * Edits are skipped so changing a caption does not count twice.
 * @param {Record<string, any>} content
 * @returns {boolean}
 */
export function isGifMessage(content) {
    if (!content || content.msgtype !== "m.image") return false;
    if (content["m.relates_to"]?.rel_type === "m.replace") return false;
    const mimetype = content.info?.mimetype;
    if (typeof mimetype === "string" && mimetype.length) return mimetype.toLowerCase() === "image/gif";
    const name = typeof content.filename === "string" ? content.filename : content.body;
    return typeof name === "string" && name.toLowerCase().endsWith(".gif");
}

/**
 * Makes a clean record from stored state content, dropping anything malformed.
 * @param {any} content
 * @returns {AchievementRecord}
 */
export function normaliseRecord(content) {
    const stats = {};
    for (const [key, value] of Object.entries(content?.stats ?? {})) {
        if (Number.isFinite(value) && value > 0) stats[key] = Math.floor(value);
    }
    const unlocked = {};
    for (const [key, value] of Object.entries(content?.unlocked ?? {})) {
        if (Number.isFinite(value)) unlocked[key] = value;
    }
    return { stats, unlocked };
}

/**
 * Adds to a stat and unlocks any achievements whose threshold is now met.
 * @param {AchievementRecord} record - Not changed; a new record is returned.
 * @param {string} stat
 * @param {number} amount
 * @param {number} now - Unlock time, ms since epoch.
 * @param {AchievementDefinition[]} [definitions]
 * @returns {{ record: AchievementRecord, newlyUnlocked: AchievementDefinition[] }}
 */
export function addToStat(record, stat, amount, now, definitions = DEFINITIONS.achievements) {
    const next = { stats: { ...record.stats }, unlocked: { ...record.unlocked } };
    next.stats[stat] = (next.stats[stat] ?? 0) + amount;
    const newlyUnlocked = definitions.filter(
        (a) => a.stat === stat && !(a.id in next.unlocked) && next.stats[stat] >= a.threshold,
    );
    for (const a of newlyUnlocked) next.unlocked[a.id] = now;
    return { record: next, newlyUnlocked };
}
