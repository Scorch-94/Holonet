/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

/*
 * Watch together: the rules for a YouTube video that plays for everyone in a call at the same time.
 *
 * Everything that happens to the video (starting it, pausing, skipping, votes to end it) is a
 * `cloud.trevors.holonet.watch` event in the call's room. Every Holonet in the call reads the same events in the same
 * order through {@link reduceWatchEvents}, so they all agree on what's playing, from where, and who has voted.
 * See watchTogetherBridge.ts for sending and receiving them, and res/holonet/holonet-watch.js for the player.
 */

import { isYouTubeLink, parseTime } from "./sounds";

/** Room event for everything that happens to a shared video. */
export const WATCH_EVENT_TYPE = "cloud.trevors.holonet.watch";

/** How many people have to vote before a video ends for everyone (just you when you're alone in the call). */
export const VOTES_TO_END = 2;

/** After a video is started, everyone gets this long to load it before it counts as playing. */
export const START_DELAY_MS = 3000;

/** Longest position accepted, so a broken event can't send players somewhere silly. */
const MAX_POSITION_SECONDS = 24 * 60 * 60;

/**
 * Why a video ended:
 *  - vote: enough people in the call voted;
 *  - alone: the only person in the call ended it (or joined an empty call where one was left behind);
 *  - finished: it played to the end;
 *  - failed: YouTube wouldn't play it for the person who started it.
 */
export type WatchEndReason = "vote" | "alone" | "finished" | "failed";

/**
 * Content of a {@link WATCH_EVENT_TYPE} event. `session` ties the events about one video together. Positions are whole
 * milliseconds, because Matrix events can't hold fractions.
 */
export type WatchEventContent =
    | { session: string; action: "start"; video_id: string; position_ms: number }
    | { session: string; action: "playback"; playing: boolean; position_ms: number }
    | { session: string; action: "vote"; end: boolean }
    | { session: string; action: "end"; reason: WatchEndReason };

declare module "matrix-js-sdk/src/types" {
    export interface TimelineEvents {
        [WATCH_EVENT_TYPE]: WatchEventContent;
    }
}

/** A watch event as it arrived. */
export interface WatchEvent {
    id: string;
    sender: string;
    /** When the homeserver got it, by the server's clock: the order everyone agrees on */
    ts: number;
    /** The same moment by this computer's clock, which may be set differently */
    localTs: number;
    content: Record<string, unknown>;
}

/** A video that's playing (or paused) for everyone in a call. */
export interface WatchSession {
    id: string;
    videoId: string;
    startedBy: string;
    playing: boolean;
    /** Where the video was at {@link anchorTs}, in seconds */
    position: number;
    /** When it was there, by this computer's clock. A playing video moves on from then. */
    anchorTs: number;
    /** Who has voted to end it */
    voters: Set<string>;
}

/** A YouTube video and where to start it. */
export interface WatchLink {
    videoId: string;
    /** Seconds into the video */
    position: number;
}

/** Whether something is a YouTube video ID. */
export function isVideoId(value: unknown): value is string {
    return typeof value === "string" && /^[\w-]{11}$/.test(value);
}

function isPosition(value: unknown): value is number {
    return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= MAX_POSITION_SECONDS;
}

/**
 * Reads a YouTube link: watch pages, youtu.be, Shorts, live and embed links, with an optional start time (`t=1m5s`).
 * @param link - What the user pasted.
 * @returns The video, or null when it isn't a link to a YouTube video.
 */
export function parseWatchLink(link: string): WatchLink | null {
    const text = /^https?:\/\//i.test(link.trim()) ? link.trim() : `https://${link.trim()}`;
    const secure = text.replace(/^http:/i, "https:");
    if (!isYouTubeLink(secure)) return null;
    const url = new URL(secure);
    const [first, second] = url.pathname.split("/").filter(Boolean);
    let videoId: string | null | undefined;
    if (url.hostname.toLowerCase() === "youtu.be") videoId = first;
    else if (first === "watch") videoId = url.searchParams.get("v");
    else if (["shorts", "live", "embed"].includes(first)) videoId = second;
    if (!isVideoId(videoId)) return null;
    const time = parseTime(url.searchParams.get("t") ?? url.searchParams.get("start") ?? "") ?? 0;
    return { videoId, position: isPosition(time) ? time : 0 };
}

/**
 * Works out which video is on from the watch events of a room, in any order.
 *
 * Only one video plays at a time: starting another while one is on does nothing, so it can't be used to get around the
 * vote. Events that make no sense are skipped.
 * @param events - The events.
 * @returns The video that's on, or null.
 */
export function reduceWatchEvents(events: Iterable<WatchEvent>): WatchSession | null {
    const reducer = new WatchReducer();
    for (const event of inOrder(events)) reducer.apply(event);
    return reducer.current;
}

/** Sorts events into the order everyone agrees on. */
export function inOrder<T extends WatchEvent>(events: Iterable<T>): T[] {
    return [...events].sort((a, b) => a.ts - b.ts || (a.id < b.id ? -1 : 1));
}

/** Follows the watch events of a room one by one, oldest first. See {@link reduceWatchEvents}. */
export class WatchReducer {
    private readonly seen = new Set<string>();
    /** The video that's on after the events so far */
    public current: WatchSession | null = null;

    public apply({ sender, localTs, content }: WatchEvent): void {
        const { current, seen } = this;
        const { session, action, position_ms: positionMs } = content;
        if (typeof session !== "string" || !session) return;
        const position = typeof positionMs === "number" ? positionMs / 1000 : undefined;
        if (action === "start") {
            if (current || seen.has(session) || !isVideoId(content.video_id) || !isPosition(position)) return;
            seen.add(session);
            this.current = {
                id: session,
                videoId: content.video_id,
                startedBy: sender,
                playing: true,
                position,
                anchorTs: localTs + START_DELAY_MS,
                voters: new Set(),
            };
            return;
        }
        if (current?.id !== session) return;
        if (action === "playback" && isPosition(position) && typeof content.playing === "boolean") {
            current.playing = content.playing;
            current.position = position;
            current.anchorTs = localTs;
        } else if (action === "vote") {
            if (content.end === true) current.voters.add(sender);
            else current.voters.delete(sender);
        } else if (action === "end" && canEnd(current, sender, content.reason)) {
            this.current = null;
        }
    }
}

/** Whether an "end" event counts. Like the rest of these rules this is checked by Holonet, not the server. */
function canEnd(session: WatchSession, sender: string, reason: unknown): boolean {
    if (reason === "vote") return session.voters.size >= VOTES_TO_END;
    if (reason === "failed") return sender === session.startedBy;
    return reason === "alone" || reason === "finished";
}

/**
 * How many votes end the video.
 * @param people - How many people are in the call.
 */
export function votesNeeded(people: number): number {
    return people <= 1 ? 1 : VOTES_TO_END;
}
