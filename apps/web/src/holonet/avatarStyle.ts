/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

/**
 * Profile picture shape and framing.
 *
 * Everyone can pick the shape their profile picture is shown in: a circle (Element's usual), a square, a diamond or a
 * hexagon like the Holonet logo. They can also frame each picture: zoom in and pick which part of it shows. Framing is
 * saved per picture, so each of your rotating profile pictures keeps its own.
 *
 * Both are saved in one custom field of the user's Matrix profile, so everyone sees them on every device:
 *
 *     { "shape": "hexagon", "framing": { "<server>/<media id>": { "x": 40, "y": 30, "zoom": 1.6 } } }
 *
 * A value read from someone's profile is never put into the page as is: the shape must be one of the fixed ids below
 * (res/css/holonet/_HolonetAvatarShape.pcss draws them), and framing numbers are checked and clamped.
 */

import { useEffect, useState } from "react";
import { type MatrixClient } from "matrix-js-sdk/src/matrix";
import { logger } from "matrix-js-sdk/src/logger";

import { refreshCallHolograms } from "./hologramColours";

/** The custom profile field the shape and framing are saved in. */
export const AVATAR_STYLE_PROFILE_KEY = "cloud.trevors.holonet.avatar_style";

/** The shapes you can pick, in menu order. Circle is what you get without picking one. */
export const AVATAR_SHAPES = ["circle", "square", "diamond", "hexagon"] as const;

/** One of {@link AVATAR_SHAPES}. */
export type AvatarShape = (typeof AVATAR_SHAPES)[number];

/** The shape of a picture whose owner hasn't picked one. */
export const DEFAULT_AVATAR_SHAPE: AvatarShape = "circle";

/** How far you can zoom into a picture. */
export const MIN_ZOOM = 1;
export const MAX_ZOOM = 3;

/** Most pictures whose framing is kept; more than the 20 rotating pictures plus a few spare. */
const MAX_FRAMED_PICTURES = 24;

/**
 * How a picture sits in its shape. `x` and `y` (0 to 100, percent of the picture) are the point that stays put when
 * zooming and that the picture is lined up on; `zoom` is from {@link MIN_ZOOM} to {@link MAX_ZOOM}.
 */
export interface AvatarFraming {
    x: number;
    y: number;
    zoom: number;
}

/** The framing of a picture nobody has framed: centred, not zoomed. */
export const DEFAULT_FRAMING: AvatarFraming = { x: 50, y: 50, zoom: 1 };

/** A user's shape and the framing of each of their pictures, by {@link pictureKey}. */
export interface AvatarStyle {
    shape: AvatarShape;
    framing: Record<string, AvatarFraming>;
}

const DEFAULT_STYLE: AvatarStyle = { shape: DEFAULT_AVATAR_SHAPE, framing: {} };

/**
 * How long a looked-up style is reused before the profile is asked again. Long, because avatars are everywhere and
 * styles rarely change; your own change shows straight away on this device either way.
 */
const CACHE_MS = 10 * 60_000;

/**
 * The shape with this id, if it's one of ours.
 * @param value - A value from someone's profile, so anything.
 */
export function avatarShape(value: unknown): AvatarShape | undefined {
    return AVATAR_SHAPES.find((shape) => shape === value);
}

const clamp = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));

/**
 * Framing from someone's profile, checked and clamped to the allowed ranges.
 * @param value - A value from someone's profile, so anything.
 * @returns The framing, or undefined if it isn't one.
 */
export function readFraming(value: unknown): AvatarFraming | undefined {
    if (!value || typeof value !== "object") return undefined;
    const { x, y, zoom } = value as Record<string, unknown>;
    if (![x, y, zoom].every((n) => typeof n === "number" && Number.isFinite(n))) return undefined;
    return {
        x: clamp(x as number, 0, 100),
        y: clamp(y as number, 0, 100),
        zoom: clamp(zoom as number, MIN_ZOOM, MAX_ZOOM),
    };
}

/**
 * A user's whole style from their profile field.
 * @param value - The profile field's value, so anything.
 */
export function readAvatarStyle(value: unknown): AvatarStyle {
    if (!value || typeof value !== "object") return DEFAULT_STYLE;
    const raw = value as { shape?: unknown; framing?: unknown };
    const framing: Record<string, AvatarFraming> = {};
    if (raw.framing && typeof raw.framing === "object") {
        for (const [key, entry] of Object.entries(raw.framing).slice(0, MAX_FRAMED_PICTURES)) {
            const read = readFraming(entry);
            if (read) framing[key] = read;
        }
    }
    return { shape: avatarShape(raw.shape) ?? DEFAULT_AVATAR_SHAPE, framing };
}

/**
 * The key a picture's framing is saved under: its server and media id. Works on an `mxc://` URI and on the http(s)
 * URLs the media repository serves it from (downloads and thumbnails of any size), so a framing saved for a picture
 * is found wherever it's shown.
 * @param url - An `mxc://` URI or a media URL.
 * @returns The key, or undefined for anything else (such as a picture that hasn't been uploaded yet).
 */
export function pictureKey(url: string | null | undefined): string | undefined {
    if (!url) return undefined;
    const match =
        /^mxc:\/\/([^/?#]+)\/([^/?#]+)/.exec(url) ??
        /\/media\/(?:v\d+\/|r0\/)?(?:download|thumbnail)\/([^/?#]+)\/([^/?#]+)/.exec(url);
    if (!match) return undefined;
    const key = `${match[1]}/${match[2]}`;
    // Server names and media ids only use these characters; anything else isn't a picture we frame. This also keeps
    // the key safe to put in a CSS selector.
    return /^[A-Za-z0-9.:[\]_-]+\/[A-Za-z0-9_-]+$/.test(key) ? key : undefined;
}

/**
 * The framing of one picture.
 * @param style - Its owner's style.
 * @param url - The picture, as an `mxc://` URI or a media URL.
 */
export function framingFor(style: AvatarStyle, url: string | null | undefined): AvatarFraming {
    const key = pictureKey(url);
    return (key && style.framing[key]) || DEFAULT_FRAMING;
}

/** Whether a framing changes anything about how the picture looks. */
export function isFramed(framing: AvatarFraming): boolean {
    return framing.zoom !== DEFAULT_FRAMING.zoom || framing.x !== DEFAULT_FRAMING.x || framing.y !== DEFAULT_FRAMING.y;
}

/**
 * The CSS custom properties that frame a picture (used by _HolonetAvatarShape.pcss).
 * @param framing - Checked framing; only numbers ever go into the style.
 */
export function framingStyle(framing: AvatarFraming): Record<string, string> {
    return {
        "--holonet-avatar-x": `${framing.x}%`,
        "--holonet-avatar-y": `${framing.y}%`,
        "--holonet-avatar-zoom": `${framing.zoom}`,
    };
}

/** How each shape is drawn. A circle needs nothing: it's how avatars look anyway. */
const SHAPE_CSS: Record<AvatarShape, string> = {
    circle: "",
    square: "--cpd-avatar-radius: 12%; border-radius: 12%;",
    diamond: "--cpd-avatar-radius: 0; border-radius: 0; clip-path: polygon(50% 0, 100% 50%, 50% 100%, 0 50%);",
    // Pointy top and bottom, like the hexagon in the Holonet logo
    hexagon:
        "--cpd-avatar-radius: 0; border-radius: 0; " +
        "clip-path: polygon(50% 0, 93.3% 25%, 93.3% 75%, 50% 100%, 6.7% 75%, 6.7% 25%);",
};

/** CSS declarations that draw an avatar in a shape. Empty for a circle. */
export function shapeDeclarations(shape: AvatarShape): string {
    return SHAPE_CSS[shape];
}

/** CSS declarations for an avatar's `<img>` that frame it. Empty when it isn't framed. */
export function framingDeclarations(framing: AvatarFraming): string {
    if (!isFramed(framing)) return "";
    const origin = `${framing.x}% ${framing.y}%`;
    return `object-position: ${origin}; transform: scale(${framing.zoom}); transform-origin: ${origin};`;
}

/** A string as a quoted CSS string. */
function cssString(value: string): string {
    // eslint-disable-next-line no-control-regex
    return `"${value.replace(/[\\"]/g, "\\$&").replace(/[\u0000-\u001f\u007f]/g, "")}"`;
}

/**
 * The CSS selector for every avatar of a user: BaseAvatar marks them with data-holonet-user; the shared components'
 * and Element Call's Compound avatars are labelled with the user ID. Repeating an attribute makes the rule win over
 * Compound's own shape rules wherever the stylesheet ends up.
 */
export function avatarSelector(userId: string): string {
    const id = cssString(userId);
    return `[data-holonet-user=${id}][data-holonet-user][data-type], [data-type][aria-label=${id}][aria-label]`;
}

/**
 * CSS that draws everyone's avatars in their shape and framing.
 * @param styles - Users' styles, by user ID.
 */
export function avatarStyleSheet(styles: Map<string, AvatarStyle>): string {
    const rules: string[] = [];
    for (const [userId, style] of styles) {
        if (!userId.startsWith("@")) continue;
        const selector = avatarSelector(userId);
        const shape = shapeDeclarations(style.shape);
        if (shape) rules.push(`:is(${selector}) { ${shape} }`);
        for (const [key, framing] of Object.entries(style.framing)) {
            const css = framingDeclarations(framing);
            // pictureKey only lets through characters that are safe in a CSS string, but check again here.
            if (css && pictureKey(`mxc://${key}`) === key)
                rules.push(`:is(${selector}) img[src*="/${key}"] { ${css} }`);
        }
    }
    return rules.join("\n");
}

interface CacheEntry {
    style: AvatarStyle;
    at: number;
}

const cache = new Map<string, CacheEntry>();
const pending = new Map<string, Promise<AvatarStyle>>();
const listeners = new Map<string, Set<(style: AvatarStyle) => void>>();

/** Forget every looked-up style. For tests. */
export function clearAvatarStyleCache(): void {
    cache.clear();
    pending.clear();
    listeners.clear();
}

/**
 * The style we already know for a user, without asking the server.
 * @param userId - Whose style.
 * @returns The style, or undefined if it hasn't been looked up yet.
 */
export function knownAvatarStyle(userId: string): AvatarStyle | undefined {
    return cache.get(userId)?.style;
}

function remember(userId: string, style: AvatarStyle): void {
    const previous = cache.get(userId)?.style;
    cache.set(userId, { style, at: Date.now() });
    if (JSON.stringify(previous) !== JSON.stringify(style)) {
        for (const listener of listeners.get(userId) ?? []) listener(style);
    }
}

/**
 * A user's shape and framing, from their profile. Lookups for the same user at the same time share one request.
 * @param client - The Matrix client.
 * @param userId - Whose style.
 * @param fresh - Ask the server even if a recent answer is known (before changing your own).
 * @returns The style; a circle with no framing if they set nothing or the server doesn't support custom profile fields.
 */
export async function getAvatarStyle(client: MatrixClient, userId: string, fresh = false): Promise<AvatarStyle> {
    const cached = cache.get(userId);
    if (!fresh && cached && Date.now() - cached.at < CACHE_MS) return cached.style;
    const inFlight = pending.get(userId);
    if (inFlight) return inFlight;

    const lookup = (async (): Promise<AvatarStyle> => {
        let style = DEFAULT_STYLE;
        try {
            // The whole profile, not getExtendedProfileProperty: that answers from the SDK's profile cache, which keeps
            // the first value it saw and isn't updated when a field changes, so changes would never show.
            style = readAvatarStyle((await client.getExtendedProfile(userId))[AVATAR_STYLE_PROFILE_KEY]);
        } catch (e) {
            // Most often a 404: they never set a style.
            logger.debug("Couldn't read avatar style", userId, e);
        }
        remember(userId, style);
        return style;
    })();
    pending.set(userId, lookup);
    try {
        return await lookup;
    } finally {
        pending.delete(userId);
    }
}

/** Save your style to your profile and show it on this device straight away. */
async function saveAvatarStyle(client: MatrixClient, style: AvatarStyle): Promise<void> {
    if (style.shape === DEFAULT_AVATAR_SHAPE && Object.keys(style.framing).length === 0) {
        await client.deleteExtendedProfileProperty(AVATAR_STYLE_PROFILE_KEY);
    } else {
        await client.setExtendedProfileProperty(AVATAR_STYLE_PROFILE_KEY, style);
    }
    remember(client.getSafeUserId(), style);
    // Calls ask again straight away, so your call tile changes too (see res/holonet/holonet-hologram.js).
    refreshCallHolograms();
}

/**
 * Save the shape of your profile picture.
 * @param client - The Matrix client.
 * @param shape - The shape.
 * @throws If the server doesn't support custom profile fields or won't let you change your profile.
 */
export async function setAvatarShape(client: MatrixClient, shape: AvatarShape): Promise<void> {
    const style = await getAvatarStyle(client, client.getSafeUserId(), true);
    await saveAvatarStyle(client, { ...style, shape });
}

/**
 * Save how one of your pictures is framed.
 * @param client - The Matrix client.
 * @param mxc - The picture's `mxc://` URI.
 * @param framing - Its framing; the default framing removes the entry.
 * @param keep - `mxc://` URIs of your pictures still in use (your profile picture and rotating pictures). Framing of
 *   any other picture is dropped, so the profile field doesn't grow forever.
 * @throws If the URI isn't an `mxc://` URI, or the profile can't be changed.
 */
export async function setAvatarFraming(
    client: MatrixClient,
    mxc: string,
    framing: AvatarFraming,
    keep: Array<string | null | undefined>,
): Promise<void> {
    const key = pictureKey(mxc);
    if (!key) throw new Error("Not a picture on the server: " + mxc);
    const style = await getAvatarStyle(client, client.getSafeUserId(), true);
    const kept = new Set([key, ...keep.map(pictureKey)]);
    const next: Record<string, AvatarFraming> = {};
    for (const [k, v] of Object.entries(style.framing)) if (kept.has(k) && k !== key) next[k] = v;
    const checked = readFraming(framing) ?? DEFAULT_FRAMING;
    if (isFramed(checked)) next[key] = checked;
    await saveAvatarStyle(client, { ...style, framing: next });
}

/**
 * Be told when a user's style changes on this device: when it's first looked up, or when you change your own.
 * @param userId - Whose style.
 * @param listener - Called with the new style.
 * @returns A function that stops the updates.
 */
export function watchAvatarStyle(userId: string, listener: (style: AvatarStyle) => void): () => void {
    let set = listeners.get(userId);
    if (!set) listeners.set(userId, (set = new Set()));
    set.add(listener);
    return () => {
        set.delete(listener);
        if (set.size === 0 && listeners.get(userId) === set) listeners.delete(userId);
    };
}

/**
 * The shape and framing to draw a user's profile picture with. Starts as whatever is already known (a plain circle if
 * nothing is) and updates once the profile has been read.
 * @param client - The Matrix client, or null/undefined when there isn't one (then it's always a plain circle).
 * @param userId - Whose picture, or undefined for something that isn't a person (a room).
 */
export function useAvatarStyle(client: MatrixClient | null | undefined, userId: string | undefined): AvatarStyle {
    const [style, setStyle] = useState<AvatarStyle>(() => (userId && knownAvatarStyle(userId)) || DEFAULT_STYLE);

    useEffect(() => {
        if (!client || !userId) {
            setStyle(DEFAULT_STYLE);
            return;
        }
        setStyle(knownAvatarStyle(userId) ?? DEFAULT_STYLE);
        const stop = watchAvatarStyle(userId, setStyle);
        void getAvatarStyle(client, userId).then(setStyle);
        return stop;
    }, [client, userId]);

    return style;
}

/** How often everyone's style is looked up again, so other people's changes show up. */
const REFRESH_MS = CACHE_MS;

/** Avatars to style: BaseAvatars of people, and Compound avatars labelled with a user ID. */
const AVATAR_ELEMENTS = '[data-holonet-user], [data-type][aria-label^="@"]';

function userIdOf(el: Element): string | null {
    const id = el.getAttribute("data-holonet-user") ?? el.getAttribute("aria-label");
    return id?.startsWith("@") ? id : null;
}

/**
 * Draw every person's avatar in this window in their shape and framing, keeping it up to date as avatars appear,
 * people change their style, and (for your own) as soon as you change it. Also lets calls do the same (see
 * {@link installAvatarStyleBridge}).
 * @param client - The Matrix client.
 * @param doc - The document; the page's own unless a test passes one.
 * @returns A function that stops it and takes the styles away.
 */
export function startAvatarStyles(client: MatrixClient, doc: Document = document): () => void {
    const sheet = doc.createElement("style");
    sheet.id = "holonet-avatar-styles";
    doc.head.appendChild(sheet);

    const seen = new Set<string>();
    const stops: Array<() => void> = [];
    let rebuildQueued = false;

    const rebuild = (): void => {
        rebuildQueued = false;
        const styles = new Map<string, AvatarStyle>();
        for (const userId of seen) {
            const style = knownAvatarStyle(userId);
            if (style) styles.set(userId, style);
        }
        const css = avatarStyleSheet(styles);
        if (sheet.textContent !== css) sheet.textContent = css;
    };
    const queueRebuild = (): void => {
        if (rebuildQueued) return;
        rebuildQueued = true;
        queueMicrotask(rebuild);
    };

    const look = (userId: string): void => {
        if (seen.has(userId)) return;
        seen.add(userId);
        stops.push(watchAvatarStyle(userId, queueRebuild));
        void getAvatarStyle(client, userId).then(queueRebuild);
    };
    const scan = (root: ParentNode): void => {
        if (root instanceof Element && root.matches(AVATAR_ELEMENTS)) {
            const id = userIdOf(root);
            if (id) look(id);
        }
        for (const el of root.querySelectorAll(AVATAR_ELEMENTS)) {
            const id = userIdOf(el);
            if (id) look(id);
        }
    };

    // Your own avatar is styled even before it's on screen, so settings changes show straight away.
    look(client.getSafeUserId());
    scan(doc.body);
    const observer = new MutationObserver((mutations) => {
        for (const mutation of mutations) {
            if (mutation.type === "attributes") scan(mutation.target as Element);
            else for (const node of mutation.addedNodes) if (node instanceof Element) scan(node);
        }
    });
    observer.observe(doc.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ["data-holonet-user", "aria-label"],
    });
    const timer = setInterval(() => {
        for (const userId of seen) void getAvatarStyle(client, userId);
    }, REFRESH_MS);
    const removeBridge = doc.defaultView ? installAvatarStyleBridge(client, doc.defaultView) : (): void => {};

    return () => {
        removeBridge();
        observer.disconnect();
        clearInterval(timer);
        for (const stop of stops) stop();
        sheet.remove();
    };
}

/** What the Element Call page can call on the Holonet window to style avatars in calls. */
export interface AvatarStyleBridge {
    /**
     * CSS declarations for a user's avatar (`avatar`, its shape) and for its `<img>` (`image`, the framing of their
     * current profile picture). Empty strings when there's nothing to change.
     */
    cssFor(userId: string): Promise<{ avatar: string; image: string }>;
}

/**
 * Let the Element Call page draw avatars in their owners' shape and framing, by putting `holonetAvatarStyles` on the
 * window. Element Call loads pictures its own way, so framing is that of the user's current profile picture.
 * @param client - The Matrix client.
 * @param win - The Holonet window; the real one unless a test passes its own.
 * @returns A function that takes the bridge away again.
 */
export function installAvatarStyleBridge(
    client: MatrixClient,
    win: Window & { holonetAvatarStyles?: AvatarStyleBridge } = window,
): () => void {
    const bridge: AvatarStyleBridge = {
        cssFor: async (userId) => {
            const style = await getAvatarStyle(client, userId);
            const avatarUrl = client.getUser(userId)?.avatarUrl;
            return { avatar: shapeDeclarations(style.shape), image: framingDeclarations(framingFor(style, avatarUrl)) };
        },
    };
    win.holonetAvatarStyles = bridge;
    return () => {
        if (win.holonetAvatarStyles === bridge) delete win.holonetAvatarStyles;
    };
}
