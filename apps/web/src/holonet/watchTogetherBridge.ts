/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

/*
 * Videos and music in calls, the Matrix side: sends and receives the events of the shared YouTube video and the music
 * queue of the call you're in, and hands the result to the Element Call page (res/holonet/holonet-watch.js), which shows
 * the players, through `window.holonetWatch`. The rules themselves are in watchTogether.ts and musicQueue.ts.
 */

import {
    Direction,
    type IRoomTimelineData,
    type MatrixClient,
    type MatrixEvent,
    MatrixEventEvent,
    type Room,
    RoomEvent,
} from "matrix-js-sdk/src/matrix";
import { logger } from "matrix-js-sdk/src/logger";
import { secureRandomString } from "matrix-js-sdk/src/randomstring";

import { UserFriendlyError } from "../languageHandler";
import { type Call, CallEvent } from "../models/Call";
import { CallStore, CallStoreEvent } from "../stores/CallStore";
import {
    type CallMediaEvent,
    fetchYouTubeDetails,
    MAX_SONGS,
    MUSIC_EVENT_TYPE,
    type MusicEventContent,
    type MusicQueue,
    reduceMusicEvents,
    type SongRemoveReason,
} from "./musicQueue";
import { VoiceControls, VoiceControlsEvent } from "./voiceControls";
import {
    parseWatchLink,
    reduceWatchEvents,
    votesNeeded,
    WATCH_EVENT_TYPE,
    type WatchEndReason,
    type WatchEventContent,
    type WatchSession,
} from "./watchTogether";

/** How far back to look for a video that was already playing when you join a call. */
const HISTORY_PAGES = 10;
const HISTORY_PAGE_SIZE = 100;
const HISTORY_MAX_AGE_MS = 6 * 60 * 60 * 1000;
/** Two people can both add the "first" song at about the same time: look this much further back than one of them */
const FIRST_SONG_MARGIN_MS = 60 * 1000;

/** Set on the page while a video is on, so a call docked in the sidebar gets taller (see _HolonetCallDock.pcss). */
export const WATCHING_CLASS = "mx_HolonetWatching";

/** Set on the page while the music player shows, so a call docked in the sidebar gets taller too. */
export const MUSIC_CLASS = "mx_HolonetMusic";

/** A song in the queue, as the Element Call page shows it. */
export interface SongView {
    song: string;
    videoId: string;
    /** Its name on YouTube, or "" when that isn't known */
    title: string;
    addedBy: string;
    addedByYou: boolean;
}

/** The music queue, as the Element Call page shows it. */
export interface MusicView {
    /** The song that's on */
    current:
        | (SongView & {
              playing: boolean;
              /** Seconds into the song at {@link anchorTs} (this computer's clock) */
              position: number;
              anchorTs: number;
              votes: number;
              votesNeeded: number;
              youVoted: boolean;
          })
        | null;
    /** Whether the music waits for a shared video to end */
    waiting: boolean;
    upNext: SongView[];
}

/** What the Element Call page needs to show the video and the music. */
export interface WatchView {
    /** Whether you're in the call, and so can add songs */
    inCall: boolean;
    /** Whether you're in the call, and so can start a video */
    canStart: boolean;
    /** Whether you deafened yourself: the video is silent too */
    silenced: boolean;
    video: {
        session: string;
        videoId: string;
        startedBy: string;
        startedByYou: boolean;
        playing: boolean;
        /** Seconds into the video at {@link anchorTs} (this computer's clock) */
        position: number;
        anchorTs: number;
        votes: number;
        votesNeeded: number;
        youVoted: boolean;
    } | null;
    music: MusicView;
}

/** What the Element Call page can call on the Holonet window. Failures are Errors with a message for the user. */
export interface WatchBridge {
    /** Calls back with the current view now and whenever it changes. Returns a function that stops it. */
    subscribe(roomId: string, onChange: (view: WatchView) => void): () => void;
    /** Starts a YouTube video for everyone in the call. */
    start(roomId: string, link: string): Promise<void>;
    /** Plays, pauses or skips the video for everyone. */
    setPlayback(roomId: string, playing: boolean, position: number): Promise<void>;
    /** Votes to end the video, or takes your vote back. */
    vote(roomId: string, end: boolean): Promise<void>;
    /** The video played to the end, or YouTube wouldn't play it. */
    ended(roomId: string, session: string, reason: "finished" | "failed"): Promise<void>;
    /** Adds a song to the end of the music queue. */
    addSong(roomId: string, link: string): Promise<void>;
    /** Plays or pauses the music for everyone. */
    setMusicPlaying(roomId: string, playing: boolean): Promise<void>;
    /** Votes to skip the song that's on, or takes your vote back. */
    voteSkip(roomId: string, skip: boolean): Promise<void>;
    /** Takes a song you added out of the queue. When it's on, the next one starts. */
    removeSong(roomId: string, song: string): Promise<void>;
    /** The song played to the end, or YouTube wouldn't play it here. */
    songEnded(roomId: string, song: string, reason: "finished" | "failed"): Promise<void>;
}

/** Turns an error into one with a sentence for the Element Call page. */
function readableError(error: unknown): Error {
    if (error instanceof UserFriendlyError && error.translatedMessage) return new Error(error.translatedMessage);
    return error instanceof Error ? error : new Error(String(error));
}

function toMs(seconds: number): number {
    return Math.max(0, Math.round(seconds * 1000));
}

/** The shared video and music of one call you're in. */
class WatchedCall {
    private readonly events = new Map<string, CallMediaEvent>();
    /** Session we already sent an "end" for, so it's only sent once */
    private ending: string | null = null;
    /** Songs we already asked to remove, and songs we already said YouTube won't play here */
    private readonly removedSongs = new Set<string>();
    private readonly failedSongs = new Set<string>();
    private stopped = false;
    private readonly joinedAt = Date.now();
    public session: WatchSession | null = null;
    public music: MusicQueue = reduceMusicEvents([]);
    /** Resolves when we know whether a video or music was already on */
    public readonly loaded: Promise<void>;

    public constructor(
        private readonly client: MatrixClient,
        public readonly call: Call,
        private readonly onChange: () => void,
    ) {
        call.on(CallEvent.Participants, this.onParticipants);
        this.loaded = this.loadHistory()
            .catch((e) => logger.warn("Holonet: couldn't check for videos and music already playing in the call", e))
            .then(() => this.endAbandoned());
    }

    public stop(): void {
        this.stopped = true;
        this.call.off(CallEvent.Participants, this.onParticipants);
    }

    /** Everyone in the call, including you: your own membership can take a moment to show up. */
    private get people(): Set<string> {
        return new Set([...this.call.participants.keys()].map((m) => m.userId).concat(this.client.getSafeUserId()));
    }

    public get votesNeeded(): number {
        return votesNeeded(this.people.size);
    }

    /** People still in the call who voted. A vote stops counting when its voter leaves. */
    private countVotes(voters: Iterable<string>): number {
        const { people } = this;
        return [...voters].filter((voter) => people.has(voter)).length;
    }

    public get votes(): number {
        return this.countVotes(this.session?.voters ?? []);
    }

    public get skipVotes(): number {
        return this.countVotes(this.music.voters);
    }

    public add(event: MatrixEvent): void {
        const id = event.getId();
        const sender = event.getSender();
        if (this.stopped || !id || !sender || this.events.has(id)) return;
        this.events.set(id, {
            id,
            type: event.getType(),
            sender,
            ts: event.getTs(),
            localTs: event.localTimestamp,
            content: event.getContent(),
        });
        const all = [...this.events.values()];
        this.session = reduceWatchEvents(all.filter(({ type }) => type === WATCH_EVENT_TYPE));
        this.music = reduceMusicEvents(all);
        this.checkVotes();
        this.onChange();
    }

    public send(content: WatchEventContent): Promise<void> {
        return this.deliver(this.client.sendEvent(this.call.roomId, WATCH_EVENT_TYPE, content));
    }

    public sendMusic(content: MusicEventContent): Promise<void> {
        return this.deliver(this.client.sendEvent(this.call.roomId, MUSIC_EVENT_TYPE, content));
    }

    private async deliver(sending: Promise<unknown>): Promise<void> {
        try {
            await sending;
        } catch (cause) {
            throw readableError(new UserFriendlyError("holonet_watch|send_failed", { cause }));
        }
    }

    public async end(session: string, reason: WatchEndReason): Promise<void> {
        if (this.stopped || this.ending === session || this.session?.id !== session) return;
        this.ending = session;
        try {
            await this.send({ session, action: "end", reason });
        } catch (e) {
            this.ending = null;
            throw e;
        }
    }

    /** Takes a song out of the queue, once. */
    public async removeSong(song: string, reason: SongRemoveReason | "failed"): Promise<void> {
        const told = reason === "failed" ? this.failedSongs : this.removedSongs;
        if (this.stopped || told.has(song) || !this.music.songs.some(({ id }) => id === song)) return;
        told.add(song);
        try {
            await this.sendMusic(reason === "failed" ? { action: "failed", song } : { action: "remove", song, reason });
        } catch (e) {
            told.delete(song);
            throw e;
        }
    }

    private readonly onParticipants = (): void => {
        this.checkVotes();
        this.onChange();
    };

    /**
     * Ends the video or skips the song once enough people voted. Everyone who voted checks this, in case one of them
     * drops out.
     */
    private checkVotes(): void {
        const { session, music, votesNeeded } = this;
        const me = this.client.getSafeUserId();
        const reason = votesNeeded === 1 ? "alone" : "vote";
        if (session?.voters.has(me) && this.votes >= votesNeeded) {
            this.end(session.id, reason).catch((e) => logger.warn("Holonet: couldn't end the video", e));
        }
        if (music.songs.length && music.voters.has(me) && this.skipVotes >= votesNeeded) {
            this.removeSong(music.songs[0].id, reason).catch((e) => logger.warn("Holonet: couldn't skip the song", e));
        }
    }

    /** A video or music from before you joined, with nobody else in the call, was left behind when everyone went. */
    private async endAbandoned(): Promise<void> {
        const { session, music } = this;
        if (this.stopped || this.people.size > 1) return;
        // First, so the music doesn't start again when the video ends
        if (music.songs.length && music.anchorTs < this.joinedAt) {
            await this.sendMusic({ action: "clear" }).catch((e) =>
                logger.warn("Holonet: couldn't clear an old music queue", e),
            );
        }
        if (session && session.anchorTs < this.joinedAt) {
            await this.end(session.id, "alone").catch((e) => logger.warn("Holonet: couldn't end an old video", e));
        }
    }

    /**
     * Reads the room's recent messages back to the start of the video that's on and the first song of the queue, if
     * there are any.
     */
    private async loadHistory(): Promise<void> {
        const oldest = Date.now() - HISTORY_MAX_AGE_MS;
        const toEvent = this.client.getEventMapper();
        const started = new Set<unknown>();
        const mentioned = new Set<unknown>();
        let queueStart: number | undefined;
        let from: string | null = null;
        for (let page = 0; page < HISTORY_PAGES && !this.stopped; page++) {
            const response = await this.client.createMessagesRequest(
                this.call.roomId,
                from,
                HISTORY_PAGE_SIZE,
                Direction.Backward,
            );
            const events = response.chunk.map(toEvent);
            await Promise.all(events.map((event) => this.client.decryptEventIfNeeded(event)));
            for (const event of events) {
                const { session, action, first } = event.getContent();
                if (event.getType() === MUSIC_EVENT_TYPE) {
                    // Nothing from before the queue was last empty matters
                    if ((action === "add" && first === true) || action === "clear") {
                        queueStart ??= event.localTimestamp;
                    }
                } else if (event.getType() === WATCH_EVENT_TYPE) {
                    mentioned.add(session);
                    if (action === "start") started.add(session);
                } else {
                    continue;
                }
                this.add(event);
            }
            const last = events.at(-1);
            if (!response.end || !last || last.localTimestamp < oldest) return;
            const videosComplete = started.size > 0 && [...mentioned].every((session) => started.has(session));
            const musicComplete = queueStart !== undefined && last.localTimestamp < queueStart - FIRST_SONG_MARGIN_MS;
            if (videosComplete && musicComplete) return;
            from = response.end;
        }
    }
}

/** Shared YouTube videos and music in the calls you're in. */
export class WatchTogether implements WatchBridge {
    private readonly calls = new Map<string, WatchedCall>();
    private readonly subscribers = new Map<string, Set<(view: WatchView) => void>>();

    public constructor(
        private readonly client: MatrixClient,
        private readonly callStore: CallStore = CallStore.instance,
        private readonly voiceControls: VoiceControls = VoiceControls.instance,
        private readonly doc: Document = document,
    ) {
        client.on(RoomEvent.Timeline, this.onTimeline);
        client.on(MatrixEventEvent.Decrypted, this.onDecrypted);
        callStore.on(CallStoreEvent.ConnectedCalls, this.onConnectedCalls);
        voiceControls.on(VoiceControlsEvent.Change, this.notifyAll);
        this.onConnectedCalls(callStore.connectedCalls);
    }

    public destroy(): void {
        this.client.off(RoomEvent.Timeline, this.onTimeline);
        this.client.off(MatrixEventEvent.Decrypted, this.onDecrypted);
        this.callStore.off(CallStoreEvent.ConnectedCalls, this.onConnectedCalls);
        this.voiceControls.off(VoiceControlsEvent.Change, this.notifyAll);
        this.onConnectedCalls(new Set());
        this.subscribers.clear();
    }

    public subscribe = (roomId: string, onChange: (view: WatchView) => void): (() => void) => {
        const subscribers = this.subscribers.get(roomId) ?? new Set();
        this.subscribers.set(roomId, subscribers);
        subscribers.add(onChange);
        onChange(this.view(roomId));
        return () => subscribers.delete(onChange);
    };

    public start = async (roomId: string, link: string): Promise<void> => {
        try {
            const video = parseWatchLink(link);
            if (!video) throw new UserFriendlyError("holonet_watch|bad_link");
            const watched = this.requireCall(roomId);
            await watched.loaded;
            if (watched.session) throw new UserFriendlyError("holonet_watch|already_playing");
            await watched.send({
                session: secureRandomString(16),
                action: "start",
                video_id: video.videoId,
                position_ms: toMs(video.position),
            });
        } catch (e) {
            throw readableError(e);
        }
    };

    public setPlayback = async (roomId: string, playing: boolean, position: number): Promise<void> => {
        const { watched, session } = this.requireVideo(roomId);
        await watched.send({ session: session.id, action: "playback", playing, position_ms: toMs(position) });
    };

    public vote = async (roomId: string, end: boolean): Promise<void> => {
        const { watched, session } = this.requireVideo(roomId);
        if (session.voters.has(this.client.getSafeUserId()) === end) return;
        await watched.send({ session: session.id, action: "vote", end });
    };

    public ended = async (roomId: string, session: string, reason: "finished" | "failed"): Promise<void> => {
        await this.calls.get(roomId)?.end(session, reason);
    };

    public addSong = async (roomId: string, link: string): Promise<void> => {
        try {
            const video = parseWatchLink(link);
            if (!video) throw new UserFriendlyError("holonet_watch|bad_link");
            const watched = this.requireCall(roomId, "holonet_watch|music_not_in_call");
            const [{ playable, title }] = await Promise.all([fetchYouTubeDetails(video.videoId), watched.loaded]);
            if (!playable) throw new UserFriendlyError("holonet_watch|unplayable");
            if (watched.music.songs.length >= MAX_SONGS) throw new UserFriendlyError("holonet_watch|queue_full");
            await watched.sendMusic({
                action: "add",
                song: secureRandomString(16),
                video_id: video.videoId,
                ...(title && { title }),
                first: !watched.music.songs.length,
            });
        } catch (e) {
            throw readableError(e);
        }
    };

    public setMusicPlaying = async (roomId: string, playing: boolean): Promise<void> => {
        const { watched, song } = this.requireSong(roomId);
        await watched.sendMusic({ action: "playback", song, playing });
    };

    public voteSkip = async (roomId: string, skip: boolean): Promise<void> => {
        const { watched, song } = this.requireSong(roomId);
        if (watched.music.voters.has(this.client.getSafeUserId()) === skip) return;
        await watched.sendMusic({ action: "vote", song, skip });
    };

    public removeSong = async (roomId: string, song: string): Promise<void> => {
        await this.calls.get(roomId)?.removeSong(song, "owner");
    };

    public songEnded = async (roomId: string, song: string, reason: "finished" | "failed"): Promise<void> => {
        const watched = this.calls.get(roomId);
        // Alone, there's nobody else it might still play for
        const alone = reason === "failed" && watched?.votesNeeded === 1;
        await watched?.removeSong(song, alone ? "alone" : reason);
    };

    private requireCall(
        roomId: string,
        message: "holonet_watch|not_in_call" | "holonet_watch|music_not_in_call" = "holonet_watch|not_in_call",
    ): WatchedCall {
        const watched = this.calls.get(roomId);
        if (!watched) throw readableError(new UserFriendlyError(message));
        return watched;
    }

    private requireSong(roomId: string): { watched: WatchedCall; song: string } {
        const watched = this.requireCall(roomId, "holonet_watch|music_not_in_call");
        const song = watched.music.songs[0]?.id;
        if (!song) throw readableError(new UserFriendlyError("holonet_watch|no_music"));
        return { watched, song };
    }

    private requireVideo(roomId: string): { watched: WatchedCall; session: WatchSession } {
        const watched = this.requireCall(roomId);
        if (!watched.session) throw readableError(new UserFriendlyError("holonet_watch|nothing_playing"));
        return { watched, session: watched.session };
    }

    private view(roomId: string): WatchView {
        const watched = this.calls.get(roomId);
        const session = watched?.session;
        const me = this.client.getSafeUserId();
        const nameOf = (userId: string): string => this.client.getRoom(roomId)?.getMember(userId)?.name ?? userId;
        return {
            inCall: !!watched,
            canStart: !!watched && !session,
            silenced: this.voiceControls.deafened,
            video:
                watched && session
                    ? {
                          session: session.id,
                          videoId: session.videoId,
                          startedBy: nameOf(session.startedBy),
                          startedByYou: session.startedBy === me,
                          playing: session.playing,
                          position: session.position,
                          anchorTs: session.anchorTs,
                          votes: watched.votes,
                          votesNeeded: watched.votesNeeded,
                          youVoted: session.voters.has(me),
                      }
                    : null,
            music: this.musicView(watched, nameOf),
        };
    }

    private musicView(watched: WatchedCall | undefined, nameOf: (userId: string) => string): MusicView {
        if (!watched) return { current: null, waiting: false, upNext: [] };
        const { songs, playing, waiting, position, anchorTs, voters } = watched.music;
        const me = this.client.getSafeUserId();
        const [current, ...upNext] = songs.map(({ id, videoId, title, addedBy }) => ({
            song: id,
            videoId,
            title,
            addedBy: nameOf(addedBy),
            addedByYou: addedBy === me,
        }));
        return {
            current: current
                ? {
                      ...current,
                      playing,
                      position,
                      anchorTs,
                      votes: watched.skipVotes,
                      votesNeeded: watched.votesNeeded,
                      youVoted: voters.has(me),
                  }
                : null,
            waiting,
            upNext,
        };
    }

    private notify(roomId: string): void {
        const calls = [...this.calls.values()];
        this.doc.body.classList.toggle(
            WATCHING_CLASS,
            calls.some(({ session }) => session),
        );
        this.doc.body.classList.toggle(
            MUSIC_CLASS,
            calls.some(({ music }) => music.songs.length > 0 && !music.waiting),
        );
        const subscribers = this.subscribers.get(roomId);
        for (const subscriber of subscribers ?? []) {
            try {
                subscriber(this.view(roomId));
            } catch (e) {
                // The call page it belonged to is gone
                logger.debug("Holonet: dropping a closed call page", e);
                subscribers!.delete(subscriber);
            }
        }
    }

    private readonly notifyAll = (): void => {
        for (const roomId of this.subscribers.keys()) this.notify(roomId);
    };

    private readonly onConnectedCalls = (calls: Set<Call>): void => {
        for (const [roomId, watched] of this.calls) {
            if (calls.has(watched.call)) continue;
            watched.stop();
            this.calls.delete(roomId);
            this.notify(roomId);
        }
        for (const call of calls) {
            if (this.calls.has(call.roomId)) continue;
            this.calls.set(call.roomId, new WatchedCall(this.client, call, () => this.notify(call.roomId)));
            this.notify(call.roomId);
        }
    };

    private readonly onTimeline = (
        event: MatrixEvent,
        room: Room | undefined,
        toStartOfTimeline: boolean | undefined,
        removed: boolean,
        data: IRoomTimelineData,
    ): void => {
        if (toStartOfTimeline || removed || !data.liveEvent || !room) return;
        this.receive(event);
    };

    /** Encrypted events are only readable a moment after they arrive. */
    private readonly onDecrypted = (event: MatrixEvent): void => {
        this.receive(event);
    };

    private receive(event: MatrixEvent): void {
        // Events still being sent have no place in the order yet: wait for them to come back from the server
        if (![WATCH_EVENT_TYPE, MUSIC_EVENT_TYPE].includes(event.getType()) || event.status !== null) return;
        this.calls.get(event.getRoomId() ?? "")?.add(event);
    }
}

/**
 * Lets the Element Call page show and control shared videos and music, by putting `holonetWatch` on the window.
 * @param client - The Matrix client.
 * @param win - The Holonet window; the real one unless a test passes its own.
 * @returns A function that undoes it.
 */
export function installWatchBridge(
    client: MatrixClient,
    win: Window & { holonetWatch?: WatchBridge } = window,
): () => void {
    const watch = new WatchTogether(client, undefined, undefined, win.document);
    win.holonetWatch = watch;
    return () => {
        watch.destroy();
        if (win.holonetWatch === watch) delete win.holonetWatch;
    };
}

/**
 * Starts a YouTube video for everyone in a room's call, for the /watch command.
 * @throws Error with a message for the user when it can't.
 */
export async function startWatching(
    roomId: string,
    link: string,
    win: Window & { holonetWatch?: WatchBridge } = window,
): Promise<void> {
    if (!win.holonetWatch) throw new UserFriendlyError("holonet_watch|not_in_call");
    await win.holonetWatch.start(roomId, link);
}

/**
 * Adds a song to the music queue of a room's call, for the /music command.
 * @throws Error with a message for the user when it can't.
 */
export async function addMusic(
    roomId: string,
    link: string,
    win: Window & { holonetWatch?: WatchBridge } = window,
): Promise<void> {
    if (!win.holonetWatch) throw new UserFriendlyError("holonet_watch|music_not_in_call");
    await win.holonetWatch.addSong(roomId, link);
}
