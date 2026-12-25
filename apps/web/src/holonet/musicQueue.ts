/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

/*
 * Music in calls: the rules for a queue of songs from YouTube that everyone in a call hears at the same time.
 *
 * It works like watchTogether.ts and is separate from it: everything that happens to the queue is a
 * `cloud.trevors.holonet.music` event in the call's room, and every Holonet in the call reads the same events in the
 * same order through {@link reduceMusicEvents}. The one link between them is that the music waits while a video is on.
 */

import {
    inOrder,
    isVideoId,
    START_DELAY_MS,
    VOTES_TO_END,
    WATCH_EVENT_TYPE,
    type WatchEvent,
    WatchReducer,
} from "./watchTogether";

/** Room event for everything that happens to the music queue. */
export const MUSIC_EVENT_TYPE = "cloud.trevors.holonet.music";

/** The most songs a queue holds, including the one that's playing. */
export const MAX_SONGS = 100;

const MAX_TITLE_LENGTH = 200;

/**
 * Why a song left the queue:
 *  - owner: whoever added it took it out;
 *  - vote: enough people in the call voted to skip it;
 *  - alone: the only person in the call skipped it;
 *  - finished: it played to the end.
 */
export type SongRemoveReason = "owner" | "vote" | "alone" | "finished";

/** Content of a {@link MUSIC_EVENT_TYPE} event. `song` ties the events about one song in the queue together. */
export type MusicEventContent =
    /** `first`: the queue was empty, so there's no need to look further back than this for older songs */
    | { action: "add"; song: string; video_id: string; title?: string; first: boolean }
    | { action: "playback"; song: string; playing: boolean }
    | { action: "vote"; song: string; skip: boolean }
    /** YouTube wouldn't play it for the sender */
    | { action: "failed"; song: string }
    | { action: "remove"; song: string; reason: SongRemoveReason }
    /** Empties a queue that was left behind when everyone went */
    | { action: "clear" };

declare module "matrix-js-sdk/src/types" {
    export interface TimelineEvents {
        [MUSIC_EVENT_TYPE]: MusicEventContent;
    }
}

/** A music or watch event as it arrived. */
export interface CallMediaEvent extends WatchEvent {
    type: string;
}

/** A song in the queue. */
export interface Song {
    id: string;
    videoId: string;
    /** Its name on YouTube, or "" when that wasn't known */
    title: string;
    addedBy: string;
}

/** The music of a call. */
export interface MusicQueue {
    /** The songs; the first is the one that's on */
    songs: Song[];
    /** Whether the first song is playing rather than paused. It's silent while {@link waiting}, though. */
    playing: boolean;
    /** Whether the music waits for a shared video to end */
    waiting: boolean;
    /** Where the first song was at {@link anchorTs}, in seconds */
    position: number;
    /** When it was there, by this computer's clock. A playing song moves on from then. */
    anchorTs: number;
    /** Who has voted to skip the first song */
    voters: Set<string>;
}

/**
 * Works out the music queue from the music and watch events of a room, in any order. Events that make no sense are
 * skipped.
 * @param events - The events.
 */
export function reduceMusicEvents(events: Iterable<CallMediaEvent>): MusicQueue {
    const video = new WatchReducer();
    const seen = new Set<string>();
    const failures = new Set<string>();
    const queue: MusicQueue = {
        songs: [],
        playing: true,
        waiting: false,
        position: 0,
        anchorTs: 0,
        voters: new Set(),
    };
    /** The same moment as `queue.anchorTs`, by the server's clock */
    let anchorServerTs = 0;

    /** Lets the song play on from its position, `delay` after an event. */
    const setAnchor = (event: WatchEvent, delay = 0): void => {
        anchorServerTs = event.ts + delay;
        queue.anchorTs = event.localTs + delay;
    };
    /** Moves the position up to an event. */
    const catchUp = (event: WatchEvent): void => {
        if (queue.playing && !queue.waiting) queue.position += Math.max(0, event.ts - anchorServerTs) / 1000;
        setAnchor(event);
    };
    const startFirstSong = (event: WatchEvent): void => {
        queue.playing = true;
        queue.position = 0;
        queue.voters.clear();
        failures.clear();
        setAnchor(event, START_DELAY_MS);
    };
    const remove = (event: WatchEvent, song: string): void => {
        const wasFirst = queue.songs[0].id === song;
        queue.songs = queue.songs.filter(({ id }) => id !== song);
        if (wasFirst) startFirstSong(event);
    };

    for (const event of inOrder(events)) {
        const { sender, content } = event;
        if (event.type === WATCH_EVENT_TYPE) {
            video.apply(event);
            const waiting = !!video.current;
            if (waiting === queue.waiting) continue;
            catchUp(event);
            queue.waiting = waiting;
            if (!waiting) setAnchor(event, START_DELAY_MS);
            continue;
        }
        if (event.type !== MUSIC_EVENT_TYPE) continue;
        const { action, song: id } = content;
        if (action === "clear") {
            queue.songs = [];
            continue;
        }
        if (typeof id !== "string" || !id) continue;
        if (action === "add") {
            if (seen.has(id) || !isVideoId(content.video_id) || queue.songs.length >= MAX_SONGS) continue;
            seen.add(id);
            const title = typeof content.title === "string" ? content.title.slice(0, MAX_TITLE_LENGTH) : "";
            queue.songs.push({ id, videoId: content.video_id, title, addedBy: sender });
            if (queue.songs.length === 1) startFirstSong(event);
            continue;
        }
        const song = queue.songs.find((s) => s.id === id);
        if (!song) continue;
        if (action === "remove" && content.reason === "owner") {
            if (sender === song.addedBy) remove(event, id);
            continue;
        }
        // Everything else is about the song that's on
        if (song !== queue.songs[0]) continue;
        if (action === "playback" && typeof content.playing === "boolean") {
            if (content.playing === queue.playing) continue;
            catchUp(event);
            queue.playing = content.playing;
        } else if (action === "vote") {
            if (content.skip === true) queue.voters.add(sender);
            else queue.voters.delete(sender);
        } else if (action === "failed") {
            // For one person it may be a country limit: it goes when it fails for whoever added it, or for two people
            failures.add(sender);
            if (sender === song.addedBy || failures.size >= VOTES_TO_END) remove(event, id);
        } else if (action === "remove") {
            const { reason } = content;
            const enoughVotes = reason === "vote" && queue.voters.size >= VOTES_TO_END;
            if (enoughVotes || reason === "alone" || reason === "finished") remove(event, id);
        }
    }
    return queue;
}

/** What YouTube says about a video. */
export interface YouTubeDetails {
    /** Whether it can play outside YouTube, as far as we know */
    playable: boolean;
    title?: string;
}

/**
 * Asks YouTube for a video's name, to show in the queue. Only the person who adds a song asks; the others get the name
 * from them.
 * @param videoId - The video.
 * @returns What YouTube said. When it can't be reached the song is still worth a try, just without a name.
 */
export async function fetchYouTubeDetails(videoId: string): Promise<YouTubeDetails> {
    const link = `https://www.youtube.com/watch?v=${videoId}`;
    try {
        const response = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(link)}`, {
            credentials: "omit",
            signal: AbortSignal.timeout(5000),
        });
        // 401: may not be shown on other sites; 400 and 404: there's no such video
        if ([400, 401, 404].includes(response.status)) return { playable: false };
        if (!response.ok) return { playable: true };
        const { title } = await response.json();
        return typeof title === "string" && title
            ? { playable: true, title: title.slice(0, MAX_TITLE_LENGTH) }
            : { playable: true };
    } catch {
        return { playable: true };
    }
}
