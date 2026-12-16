/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

/** One bullet in the "What's new" window, with any bullets nested under it. */
export interface WhatsNewItem {
    text: string;
    children: string[];
}

/** A "### Heading" group of bullets. Bullets before the first heading have no title. */
export interface WhatsNewGroup {
    title: string | null;
    items: WhatsNewItem[];
}

/** What the "What's new" window shows. */
export interface WhatsNew {
    /** The Holonet version to name in the title, or null when the app's version isn't a Holonet one (the web app). */
    version: string | null;
    groups: WhatsNewGroup[];
}

/** localStorage key holding which notes were last shown on this device. */
export const WHATS_NEW_SEEN_KEY = "holonet_whats_new_seen";

/**
 * Finds the changelog section for a version, falling back to "Unreleased". Builds are made before the
 * changelog's "Unreleased" heading is renamed to the version, so a build's own notes are usually under
 * "Unreleased" (the same rule the release workflow uses for the release page).
 */
export function findChangelogSection(changelog: string, version: string): string {
    const sections = changelog.split(/^## /m).slice(1);
    const byHeading = new Map<string, string>();
    for (const section of sections) {
        const newline = section.indexOf("\n");
        const heading = newline === -1 ? section : section.slice(0, newline);
        const body = newline === -1 ? "" : section.slice(newline + 1);
        const name = heading.split(" (")[0].trim();
        if (!byHeading.has(name)) byHeading.set(name, body);
    }
    return byHeading.get(version.replace(/^v/, "")) ?? byHeading.get("Unreleased") ?? "";
}

/** Turns a changelog section into headed groups of bullets, joining wrapped lines. */
export function parseChangelogSection(section: string): WhatsNewGroup[] {
    const groups: WhatsNewGroup[] = [];
    let group: WhatsNewGroup | null = null;
    // The top-level bullet a wrapped line continues, and whether it continues that bullet's last nested one.
    let item: WhatsNewItem | null = null;
    let inChild = false;

    for (const line of section.split("\n")) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        if (trimmed.startsWith("#")) {
            group = { title: trimmed.replace(/^#+\s*/, ""), items: [] };
            groups.push(group);
            item = null;
            continue;
        }
        const bullet = /^(\s*)[-*]\s+(.*)$/.exec(line);
        if (bullet) {
            const nested = bullet[1].length >= 2 && item !== null;
            if (nested) {
                item!.children.push(bullet[2]);
                inChild = true;
            } else {
                if (!group) {
                    group = { title: null, items: [] };
                    groups.push(group);
                }
                item = { text: bullet[2], children: [] };
                group.items.push(item);
                inChild = false;
            }
            continue;
        }
        // A wrapped line continues the bullet above it.
        if (!item) continue;
        if (inChild) {
            item.children[item.children.length - 1] += " " + trimmed;
        } else {
            item.text += " " + trimmed;
        }
    }
    return groups.filter((g) => g.items.length > 0);
}

/** Holonet desktop versions are 2.<build>.0; the web app reports Element's own 1.x version instead. */
export function isHolonetVersion(version: string): boolean {
    const major = Number(version.replace(/^v/, "").split(".")[0]);
    return Number.isInteger(major) && major >= 2;
}

/** Works out what the "What's new" window should show for this version, or null when there's nothing new. */
export function getWhatsNew(changelog: string, version: string): WhatsNew | null {
    const groups = parseChangelogSection(findChangelogSection(changelog, version));
    if (groups.length === 0) return null;
    return { version: isHolonetVersion(version) ? version.replace(/^v/, "") : null, groups };
}

/**
 * A short fingerprint of what was shown, so the window appears again when either the version or the notes
 * change (the web app's version stays the same between Holonet releases).
 */
export function whatsNewKey(version: string, whatsNew: WhatsNew): string {
    const text = JSON.stringify(whatsNew.groups);
    let hash = 5381;
    for (let i = 0; i < text.length; i++) hash = ((hash << 5) + hash + text.charCodeAt(i)) | 0;
    return `${version}:${(hash >>> 0).toString(36)}`;
}

/**
 * Whether this device already had a signed-in session when the app started. Read once, when this module
 * loads, which is before sign-in. A fresh install has no session, so its first launch doesn't count as an
 * update.
 */
const hadSessionAtStartup = ((): boolean => {
    try {
        return window.localStorage.getItem("mx_user_id") !== null;
    } catch {
        return false;
    }
})();

/**
 * Decides whether to show the "What's new" window now, and records that it was shown. Shows it once per
 * version (and per set of notes) on each device, and not on the very first launch of a fresh install.
 */
export function takeWhatsNewToShow(
    changelog: string,
    version: string,
    storage: Storage = window.localStorage,
    hadSession: boolean = hadSessionAtStartup,
): WhatsNew | null {
    const whatsNew = getWhatsNew(changelog, version);
    if (!whatsNew) return null;

    const key = whatsNewKey(version, whatsNew);
    const seen = storage.getItem(WHATS_NEW_SEEN_KEY);
    if (seen === key) return null;
    storage.setItem(WHATS_NEW_SEEN_KEY, key);
    // First run on this device: only show it to people who were already using the app before this update.
    if (seen === null && !hadSession) return null;
    return whatsNew;
}
