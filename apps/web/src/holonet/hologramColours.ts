/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

/**
 * Hologram colours.
 *
 * In a call, a camera-off avatar is shown as a hologram (res/holonet/holonet-hologram.css). Everyone can pick one of
 * twelve colours for their own hologram, one of them "clear" (the picture keeps its own colours but still flickers,
 * with a white beam); it's saved in their Matrix profile (a custom profile field), so everyone in
 * the call sees it and it follows them to every call. With no colour picked, the hologram uses the theme's colour.
 *
 * The Element Call page asks for colours through `window.holonetHologramColours` (see {@link installHologramBridge}),
 * by user ID, and only ever gets one of the fixed colours below back: a profile value is never put into CSS as is.
 */

import { type MatrixClient } from "matrix-js-sdk/src/matrix";
import { logger } from "matrix-js-sdk/src/logger";

/** The custom profile field the colour is saved in. */
export const HOLOGRAM_COLOUR_PROFILE_KEY = "cloud.trevors.holonet.hologram_colour";

/** The colours you can pick, in menu order. */
export const HOLOGRAM_COLOURS = [
    { id: "cyan", hex: "#3fd2ff" },
    { id: "blue", hex: "#4a86ff" },
    { id: "indigo", hex: "#7a6bff" },
    { id: "purple", hex: "#b46bff" },
    { id: "pink", hex: "#ff6bd6" },
    { id: "red", hex: "#ff4a4a" },
    { id: "orange", hex: "#ff9a3d" },
    { id: "gold", hex: "#ffd23f" },
    { id: "lime", hex: "#b6ff4a" },
    { id: "green", hex: "#4aff8a" },
    { id: "teal", hex: "#3fffd2" },
    { id: "clear", hex: "#e8f4ff" },
] as const;

/** The colour that leaves the picture in its own colours; only the beam and glow use its hex. */
export const CLEAR_HOLOGRAM_COLOUR: HologramColourId = "clear";

/** One of {@link HOLOGRAM_COLOURS}' ids. */
export type HologramColourId = (typeof HOLOGRAM_COLOURS)[number]["id"];

/** How long a looked-up colour is reused before the profile is asked again, so a change shows up mid-call. */
const CACHE_MS = 15_000;

/** The `<iframe>` of an embedded Element Call page. */
const CALL_FRAME_SELECTOR = 'iframe[src*="/widgets/element-call/"]';

/** What the Element Call page can call on the Holonet window. */
export interface HologramColourBridge {
    /**
     * The hologram colour a user picked, or null to use the theme's colour. `hex` colours the beam and glow; `tint` is
     * whether the picture is tinted with it too (false for the clear colour).
     */
    colourFor(userId: string): Promise<{ hex: string; tint: boolean } | null>;
}

/** What holonet-hologram.js puts on the Element Call page's window. */
interface HologramFrame {
    holonetHologram?: { refresh(): void };
}

/**
 * The colour with this id, if it's one of ours.
 * @param id - A value from someone's profile, so anything.
 */
export function hologramColour(id: unknown): (typeof HOLOGRAM_COLOURS)[number] | undefined {
    return HOLOGRAM_COLOURS.find((colour) => colour.id === id);
}

const cache = new Map<string, { id: HologramColourId | null; at: number }>();

/** Forget every looked-up colour. For tests. */
export function clearHologramColourCache(): void {
    cache.clear();
}

/**
 * The colour a user picked, from their profile.
 * @param client - The Matrix client.
 * @param userId - Whose colour.
 * @returns The colour's id, or null for none (or when the server doesn't support custom profile fields).
 */
export async function getHologramColour(client: MatrixClient, userId: string): Promise<HologramColourId | null> {
    const cached = cache.get(userId);
    if (cached && Date.now() - cached.at < CACHE_MS) return cached.id;
    let id: HologramColourId | null = null;
    try {
        // Not getExtendedProfileProperty: the SDK keeps the first value it reads in its store for good and doesn't
        // update it when the profile changes, so a colour picked later would flip back to the old one.
        const profile = await client.getExtendedProfile(userId);
        id = hologramColour(profile[HOLOGRAM_COLOUR_PROFILE_KEY])?.id ?? null;
    } catch (e) {
        logger.debug("Couldn't read hologram colour", userId, e);
    }
    cache.set(userId, { id, at: Date.now() });
    return id;
}

/**
 * Save your hologram colour to your profile and show it in any call you're in straight away.
 * @param client - The Matrix client.
 * @param id - The colour, or null to go back to the theme's colour.
 * @param doc - The document with the call in it; the page's own unless a test passes one.
 * @throws If the server doesn't support custom profile fields or won't let you change your profile.
 */
export async function setHologramColour(
    client: MatrixClient,
    id: HologramColourId | null,
    doc: Document = document,
): Promise<void> {
    if (id) await client.setExtendedProfileProperty(HOLOGRAM_COLOUR_PROFILE_KEY, id);
    else await client.deleteExtendedProfileProperty(HOLOGRAM_COLOUR_PROFILE_KEY);
    cache.set(client.getSafeUserId(), { id, at: Date.now() });
    refreshCallHolograms(doc);
}

/**
 * Ask every open Element Call page to look up hologram colours again.
 * @param doc - The document with the call in it.
 */
export function refreshCallHolograms(doc: Document = document): void {
    for (const frame of doc.querySelectorAll<HTMLIFrameElement>(CALL_FRAME_SELECTOR)) {
        try {
            (frame.contentWindow as (Window & HologramFrame) | null)?.holonetHologram?.refresh();
        } catch (e) {
            logger.debug("Couldn't refresh call holograms", e);
        }
    }
}

/**
 * Let the Element Call page look up hologram colours, by putting `holonetHologramColours` on the window.
 * @param client - The Matrix client.
 * @param win - The Holonet window; the real one unless a test passes its own.
 * @returns A function that takes the bridge away again.
 */
export function installHologramBridge(
    client: MatrixClient,
    win: Window & { holonetHologramColours?: HologramColourBridge } = window,
): () => void {
    const bridge: HologramColourBridge = {
        colourFor: async (userId) => {
            const colour = hologramColour(await getHologramColour(client, userId));
            return colour ? { hex: colour.hex, tint: colour.id !== CLEAR_HOLOGRAM_COLOUR } : null;
        },
    };
    win.holonetHologramColours = bridge;
    return () => {
        if (win.holonetHologramColours === bridge) delete win.holonetHologramColours;
    };
}
