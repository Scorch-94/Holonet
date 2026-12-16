/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import SdkConfig from "../SdkConfig";

/**
 * GIF search for the composer's GIF picker, backed by KLIPY (https://klipy.com).
 * Tenor's API, which most chat apps used for this, was switched off by Google on 2026-06-30.
 */

/** Base address of the KLIPY API. The app key goes in the path after it. */
export const KLIPY_API_BASE = "https://api.klipy.com/api/v1/";

/** How many GIFs to ask for per page. KLIPY accepts 8 to 50. */
export const GIFS_PER_PAGE = 24;

/** One GIF as the picker needs it. */
export interface HolonetGif {
    /** KLIPY's id for the GIF. */
    id: string;
    /** Short description, used as the image's alt text and the sent file's name. */
    title: string;
    /** Small animated image shown in the picker grid. */
    previewUrl: string;
    /** The GIF file that gets uploaded and sent to the room. */
    gifUrl: string;
    /** Size of the preview, so the grid can keep its shape while images load. */
    width: number;
    height: number;
}

/** A page of results. */
export interface HolonetGifPage {
    gifs: HolonetGif[];
    /** Whether asking for the next page would return more. */
    hasNext: boolean;
}

interface KlipyMedia {
    url?: string;
    width?: number | string;
    height?: number | string;
}

type KlipyFormats = Partial<Record<"gif" | "webp" | "jpg" | "mp4", KlipyMedia>>;

interface KlipyItem {
    id?: number | string;
    slug?: string;
    title?: string;
    type?: string;
    file?: Partial<Record<"hd" | "md" | "sm" | "xs", KlipyFormats>>;
}

interface KlipyResponse {
    result?: boolean;
    data?: { data?: KlipyItem[]; has_next?: boolean };
}

/**
 * The KLIPY app key from config.json (`holonet_gif_api_key`).
 * @returns The key, or undefined when GIF search isn't set up, in which case the GIF button is hidden.
 */
export function getGifApiKey(): string | undefined {
    const key = SdkConfig.get().holonet_gif_api_key?.trim();
    return key || undefined;
}

/**
 * Builds the address for a search, or for trending GIFs when the query is empty.
 * @param apiKey - KLIPY app key.
 * @param query - What the user typed.
 * @param page - Page number, from 1.
 */
export function buildGifSearchUrl(apiKey: string, query: string, page = 1): string {
    const trimmed = query.trim();
    const url = new URL(`${encodeURIComponent(apiKey)}/gifs/${trimmed ? "search" : "trending"}`, KLIPY_API_BASE);
    if (trimmed) url.searchParams.set("q", trimmed);
    url.searchParams.set("page", String(page));
    url.searchParams.set("per_page", String(GIFS_PER_PAGE));
    // KLIPY's recommended safety level.
    url.searchParams.set("content_filter", "medium");
    url.searchParams.set("format_filter", "gif,webp");
    return url.toString();
}

function httpsUrl(media: KlipyMedia | undefined): string | undefined {
    return media?.url?.startsWith("https://") ? media.url : undefined;
}

/**
 * Turns one KLIPY result into a {@link HolonetGif}. Ads and results without a usable GIF are dropped.
 * @param item - One entry from KLIPY's result list.
 * @returns The GIF, or undefined when it can't be shown or sent.
 */
export function parseKlipyItem(item: KlipyItem): HolonetGif | undefined {
    if (item.type === "ad" || !item.file) return undefined;
    const { hd, md, sm, xs } = item.file;

    // Send a medium-sized GIF: big enough to look good in the timeline, small enough to upload quickly.
    const gifUrl = httpsUrl(md?.gif) ?? httpsUrl(sm?.gif) ?? httpsUrl(hd?.gif) ?? httpsUrl(xs?.gif);
    if (!gifUrl) return undefined;

    // The grid uses the small WebP where there is one, as it's much lighter than the GIF.
    const preview =
        [sm?.webp, sm?.gif, xs?.webp, xs?.gif, md?.webp, md?.gif].find((media) => httpsUrl(media)) ?? md?.gif;
    const width = Number(preview?.width) || 1;
    const height = Number(preview?.height) || 1;

    return {
        id: String(item.id ?? item.slug ?? gifUrl),
        title: item.title?.trim() || "GIF",
        previewUrl: httpsUrl(preview) ?? gifUrl,
        gifUrl,
        width,
        height,
    };
}

/**
 * Turns KLIPY's response into a page of GIFs.
 * @param body - The parsed JSON response.
 * @throws when KLIPY reports a failure.
 */
export function parseKlipyResponse(body: KlipyResponse): HolonetGifPage {
    if (body.result === false || !Array.isArray(body.data?.data)) {
        throw new Error("GIF search failed");
    }
    const gifs = body.data.data.map(parseKlipyItem).filter((gif): gif is HolonetGif => !!gif);
    return { gifs, hasNext: !!body.data.has_next };
}

/**
 * Searches KLIPY, or lists trending GIFs when the query is empty.
 * @param apiKey - KLIPY app key.
 * @param query - What the user typed.
 * @param page - Page number, from 1.
 * @param signal - Cancels the request when the user keeps typing.
 */
export async function searchGifs(
    apiKey: string,
    query: string,
    page = 1,
    signal?: AbortSignal,
): Promise<HolonetGifPage> {
    const response = await fetch(buildGifSearchUrl(apiKey, query, page), { signal });
    if (!response.ok) throw new Error(`GIF search failed (${response.status})`);
    return parseKlipyResponse(await response.json());
}

/**
 * Makes a file name for a GIF that's about to be uploaded, from its title.
 * @param gif - The GIF.
 */
export function gifFileName(gif: HolonetGif): string {
    const base = gif.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 60);
    return `${base || "gif"}.gif`;
}

/**
 * Downloads a GIF so it can be uploaded to the homeserver. Sending our own copy, rather than a link to KLIPY,
 * means people in the room load it from trevors.cloud and the GIF keeps working if KLIPY removes it.
 * @param gif - The GIF to download.
 */
export async function downloadGif(gif: HolonetGif): Promise<File> {
    const response = await fetch(gif.gifUrl);
    if (!response.ok) throw new Error(`GIF download failed (${response.status})`);
    const blob = await response.blob();
    return new File([blob], gifFileName(gif), { type: "image/gif" });
}
