/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { ClientEvent, type Room } from "matrix-js-sdk/src/matrix";
import classNames from "classnames";
import { Button, IconButton } from "@vector-im/compound-web";
import {
    CloseIcon,
    DeleteIcon,
    FavouriteIcon,
    FavouriteSolidIcon,
    PlaySolidIcon,
    PlusIcon,
    ReactionAddIcon,
    ReactionSolidIcon,
    VolumeOnIcon,
} from "@vector-im/compound-design-tokens/assets/web/icons";

import { _t, UserFriendlyError } from "../../../../languageHandler";
import { useMatrixClientContext } from "../../../../contexts/MatrixClientContext";
import { useRoomState } from "../../../../hooks/useRoomState";
import { useAccountData } from "../../../../hooks/useAccountData";
import { useEventEmitterState } from "../../../../hooks/useEventEmitter";
import { createSoundboardRoom, findSoundboardRoom, joinSoundboardRoom } from "../../../../holonet/soundboardRoom";
import {
    addSound,
    addSoundFromFile,
    canLetEveryoneAddSounds,
    canManageSounds,
    getSoundVolume,
    letEveryoneAddSounds,
    listSounds,
    MAX_SOUND_SECONDS,
    playSound,
    removeSound,
    setSoundVolume,
    SOUND_EVENT_TYPE,
} from "../../../../holonet/sounds";
import {
    canSetSoundEmoji,
    EMOJI_IMAGE_TYPES,
    listSoundEmojis,
    removeSoundEmoji,
    setSoundEmoji,
    uploadSoundEmoji,
} from "../../../../holonet/callReactions";
import { mediaFromMxc } from "../../../../customisations/Media";
import {
    favouritesIn,
    SOUND_FAVOURITES_EVENT_TYPE,
    type SoundFavourites,
    setSoundFavourite,
} from "../../../../holonet/soundFavourites";

/** Turns an error into a sentence for the user. */
function errorText(error: unknown): string {
    if (error instanceof UserFriendlyError && error.translatedMessage) return error.translatedMessage;
    return _t("holonet_soundboard|error_generic");
}

interface Props {
    /** The room of the call you're in, which sounds play into. Undefined outside a call. */
    callRoomId?: string;
    /** Closes the panel. */
    onFinished: () => void;
}

type Status = "loading" | "missing" | "creating" | "error" | "ready";

/**
 * Holonet: the soundboard panel opened from the status bar. Shows the shared soundboard (one for the whole app),
 * joining its room first if needed, or offers to set it up when it doesn't exist yet.
 */
export function HolonetSoundboardPanel({ callRoomId, onFinished }: Props): JSX.Element {
    const client = useMatrixClientContext();
    const [roomId, setRoomId] = useState<string | null>(() => findSoundboardRoom(client)?.roomId ?? null);
    const [status, setStatus] = useState<Status>(roomId ? "ready" : "loading");

    useEffect(() => {
        if (roomId) return;
        let cancelled = false;
        joinSoundboardRoom(client).then(
            (room) => {
                if (cancelled) return;
                setRoomId(room?.roomId ?? null);
                setStatus(room ? "ready" : "missing");
            },
            () => !cancelled && setStatus("error"),
        );
        return () => {
            cancelled = true;
        };
    }, [client, roomId]);

    // A room we just created only shows up once it has synced
    const getRoom = useCallback(() => (roomId ? client.getRoom(roomId) : null), [client, roomId]);
    const room = useEventEmitterState(client, ClientEvent.Room, getRoom) ?? getRoom();

    const setUp = async (): Promise<void> => {
        setStatus("creating");
        try {
            setRoomId(await createSoundboardRoom(client));
            setStatus("ready");
        } catch {
            setStatus("error");
        }
    };

    const callRoomName = callRoomId ? client.getRoom(callRoomId)?.name : undefined;
    const subtitle = callRoomName
        ? _t("holonet_soundboard|playing_into", { room: callRoomName })
        : _t("holonet_soundboard|join_call_to_play");

    if (status === "ready" && room) {
        return <SoundboardContents room={room} callRoomId={callRoomId} subtitle={subtitle} onFinished={onFinished} />;
    }
    return (
        <div className="mx_HolonetSoundboard">
            <PanelHeader title={_t("holonet_soundboard|title")} roomName={subtitle} onFinished={onFinished} />
            <div className="mx_HolonetSoundboard_setup">
                {status === "missing" && (
                    <>
                        <p>{_t("holonet_soundboard|not_set_up")}</p>
                        <Button kind="primary" size="md" onClick={() => void setUp()}>
                            {_t("holonet_soundboard|set_up")}
                        </Button>
                    </>
                )}
                {status === "error" && (
                    <p className="mx_HolonetSoundboard_error" role="alert">
                        {_t("holonet_soundboard|load_failed")}
                    </p>
                )}
                {(status === "loading" || status === "creating" || (status === "ready" && !room)) && (
                    <p>{_t("holonet_soundboard|loading")}</p>
                )}
            </div>
        </div>
    );
}

/**
 * How loud the sounds you play are, for everyone in the call (they go out through your microphone). Kept on this
 * device and used by /sound too.
 */
function VolumeSlider(): JSX.Element {
    const [percent, setPercent] = useState(() => Math.round(getSoundVolume() * 100));
    const label = _t("holonet_soundboard|volume");
    return (
        <label className="mx_HolonetSoundboard_volume">
            <VolumeOnIcon width="20px" height="20px" aria-hidden />
            <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={percent}
                onChange={(e) => {
                    const value = Number(e.target.value);
                    setPercent(value);
                    setSoundVolume(value / 100);
                }}
                aria-label={label}
                aria-valuetext={`${percent}%`}
                title={label}
            />
            <span className="mx_HolonetSoundboard_volumeValue" aria-hidden>
                {percent}%
            </span>
        </label>
    );
}

/** The soundboard itself: the shared room's sounds with your starred ones first, and the add form. */
function SoundboardContents({
    room,
    callRoomId,
    subtitle,
    onFinished,
}: {
    room: Room;
    callRoomId?: string;
    subtitle: string;
    onFinished: () => void;
}): JSX.Element {
    const client = useMatrixClientContext();
    const roomId = room.roomId;
    const sounds = useRoomState(room, () => listSounds(room));
    const canAdd = useRoomState(room, (state) => state.maySendStateEvent(SOUND_EVENT_TYPE, client.getSafeUserId()));
    const canOpenToEveryone = useRoomState(room, () => canLetEveryoneAddSounds(room, client.getSafeUserId()));
    // Only the soundboard room's admins can remove and replace sounds
    const canManage = useRoomState(room, () => canManageSounds(room, client.getSafeUserId()));
    const favourites = favouritesIn(useAccountData<SoundFavourites>(client, SOUND_FAVOURITES_EVENT_TYPE), roomId);
    // Sounds with a picture are sound emojis in the call's reaction menu
    const emojis = new Map(useRoomState(room, () => listSoundEmojis(room)).map(({ name, image }) => [name, image]));
    const emojiInput = useRef<HTMLInputElement>(null);
    const [emojiFor, setEmojiFor] = useState<string | null>(null);

    const [adding, setAdding] = useState(false);
    const [query, setQuery] = useState("");
    const [error, setError] = useState<string | null>(null);
    const [playing, setPlaying] = useState<string | null>(null);

    const play = useCallback(
        async (name: string): Promise<void> => {
            setError(null);
            setPlaying(name);
            try {
                if (!callRoomId) throw new UserFriendlyError("slash_command|holonet_sound|not_in_call");
                await playSound(client, room, name, callRoomId);
            } catch (e) {
                setError(errorText(e));
            } finally {
                setPlaying((current) => (current === name ? null : current));
            }
        },
        [client, room, callRoomId],
    );

    const [opening, setOpening] = useState(false);
    const openToEveryone = useCallback(async (): Promise<void> => {
        setError(null);
        setOpening(true);
        try {
            await letEveryoneAddSounds(client, room);
        } catch (e) {
            setError(errorText(e));
        } finally {
            setOpening(false);
        }
    }, [client, room]);

    const remove = useCallback(
        (name: string): void => {
            setError(null);
            removeSound(client, roomId, name).catch((e) => setError(errorText(e)));
        },
        [client, roomId],
    );

    const pickEmoji = (name: string): void => {
        setError(null);
        setEmojiFor(name);
        emojiInput.current?.click();
    };

    const onEmojiPicked = (file: File | undefined): void => {
        const name = emojiFor;
        setEmojiFor(null);
        if (emojiInput.current) emojiInput.current.value = "";
        if (!file || !name) return;
        setSoundEmoji(client, room, name, file).catch((e) => setError(errorText(e)));
    };

    const removeEmoji = (name: string): void => {
        setError(null);
        removeSoundEmoji(client, room, name).catch((e) => setError(errorText(e)));
    };

    const toggleFavourite = useCallback(
        (name: string, favourite: boolean): void => {
            setSoundFavourite(client, roomId, name, favourite).catch((e) => setError(errorText(e)));
        },
        [client, roomId],
    );

    const filter = query.trim().toLowerCase();
    const shown = sounds.filter((name) => name.includes(filter));
    const starred = shown.filter((name) => favourites.includes(name));
    const others = shown.filter((name) => !favourites.includes(name));

    const renderRow = (name: string): JSX.Element => {
        const favourite = favourites.includes(name);
        const emoji = emojis.get(name);
        const emojiSrc = emoji ? mediaFromMxc(emoji, client).srcHttp : null;
        const canSetEmoji = canSetSoundEmoji(room, client.getSafeUserId(), name);
        const starLabel = favourite
            ? _t("holonet_soundboard|unfavourite", { name })
            : _t("holonet_soundboard|favourite", { name });
        return (
            <li key={name} className="mx_HolonetSoundboard_row">
                <button
                    type="button"
                    className={classNames("mx_HolonetSoundboard_play", {
                        mx_HolonetSoundboard_playing: playing === name,
                    })}
                    onClick={() => void play(name)}
                    aria-label={_t("holonet_soundboard|play", { name })}
                >
                    <span className="mx_HolonetSoundboard_playIcon" aria-hidden>
                        <PlaySolidIcon />
                    </span>
                    <span className="mx_HolonetSoundboard_name">{name}</span>
                    {emojiSrc && (
                        <img
                            className="mx_HolonetSoundboard_emoji"
                            src={emojiSrc}
                            alt=""
                            title={_t("holonet_soundboard|emoji_in_calls")}
                        />
                    )}
                </button>
                {canSetEmoji &&
                    (emoji ? (
                        <IconButton
                            size="28px"
                            className="mx_HolonetSoundboard_emojiButton"
                            onClick={() => removeEmoji(name)}
                            aria-label={_t("holonet_soundboard|remove_emoji", { name })}
                        >
                            <ReactionSolidIcon />
                        </IconButton>
                    ) : (
                        <IconButton
                            size="28px"
                            className="mx_HolonetSoundboard_emojiButton"
                            onClick={() => pickEmoji(name)}
                            aria-label={_t("holonet_soundboard|add_emoji", { name })}
                        >
                            <ReactionAddIcon />
                        </IconButton>
                    ))}
                <IconButton
                    size="28px"
                    className={classNames("mx_HolonetSoundboard_star", { mx_HolonetSoundboard_starred: favourite })}
                    onClick={() => toggleFavourite(name, !favourite)}
                    aria-label={starLabel}
                    aria-pressed={favourite}
                >
                    {favourite ? <FavouriteSolidIcon /> : <FavouriteIcon />}
                </IconButton>
                {canManage && (
                    <IconButton
                        size="28px"
                        className="mx_HolonetSoundboard_remove"
                        onClick={() => remove(name)}
                        aria-label={_t("holonet_soundboard|remove", { name })}
                    >
                        <DeleteIcon />
                    </IconButton>
                )}
            </li>
        );
    };

    if (adding) {
        return (
            <AddSoundForm roomId={roomId} roomName={subtitle} onDone={() => setAdding(false)} onFinished={onFinished} />
        );
    }

    return (
        <div className="mx_HolonetSoundboard">
            <PanelHeader title={_t("holonet_soundboard|title")} roomName={subtitle} onFinished={onFinished} />
            {sounds.length > 0 && (
                <input
                    className="mx_HolonetSoundboard_search"
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={_t("holonet_soundboard|search")}
                    aria-label={_t("holonet_soundboard|search")}
                />
            )}
            <VolumeSlider />
            <input
                ref={emojiInput}
                type="file"
                accept={EMOJI_IMAGE_TYPES.join(",")}
                hidden
                data-testid="holonet-sound-emoji-file"
                onChange={(e) => onEmojiPicked(e.target.files?.[0])}
            />
            <div className="mx_HolonetSoundboard_list">
                {sounds.length === 0 && <p className="mx_HolonetSoundboard_empty">{_t("holonet_soundboard|empty")}</p>}
                {sounds.length > 0 && shown.length === 0 && (
                    <p className="mx_HolonetSoundboard_empty">{_t("holonet_soundboard|no_results")}</p>
                )}
                {starred.length > 0 && (
                    <>
                        <h3 className="mx_HolonetSoundboard_section">{_t("holonet_soundboard|favourites")}</h3>
                        <ul>{starred.map(renderRow)}</ul>
                    </>
                )}
                {others.length > 0 && (
                    <>
                        {starred.length > 0 && (
                            <h3 className="mx_HolonetSoundboard_section">{_t("holonet_soundboard|all_sounds")}</h3>
                        )}
                        <ul>{others.map(renderRow)}</ul>
                    </>
                )}
            </div>
            {error && (
                <p className="mx_HolonetSoundboard_error" role="alert">
                    {error}
                </p>
            )}
            <div className="mx_HolonetSoundboard_footer">
                {canAdd ? (
                    <button type="button" className="mx_HolonetSoundboard_addButton" onClick={() => setAdding(true)}>
                        <PlusIcon width="16px" height="16px" aria-hidden />
                        {_t("holonet_soundboard|add")}
                    </button>
                ) : (
                    // Adding a sound changes room state, which needs the room's level for sounds
                    <p className="mx_HolonetSoundboard_hint mx_HolonetSoundboard_noPermission">
                        {_t("holonet_soundboard|no_permission")}
                    </p>
                )}
                {canOpenToEveryone && (
                    <button
                        type="button"
                        className="mx_HolonetSoundboard_link mx_HolonetSoundboard_openToEveryone"
                        onClick={() => void openToEveryone()}
                        disabled={opening}
                    >
                        {_t("holonet_soundboard|let_everyone_add")}
                    </button>
                )}
            </div>
        </div>
    );
}

function PanelHeader({
    title,
    roomName,
    onFinished,
}: {
    title: string;
    roomName: string;
    onFinished: () => void;
}): JSX.Element {
    return (
        <div className="mx_HolonetSoundboard_header">
            <div className="mx_HolonetSoundboard_titles">
                <h2 className="mx_HolonetSoundboard_title">{title}</h2>
                <span className="mx_HolonetSoundboard_room">{roomName}</span>
            </div>
            <IconButton size="28px" onClick={onFinished} aria-label={_t("action|close")}>
                <CloseIcon />
            </IconButton>
        </div>
    );
}

type Source = "file" | "link";

/** The form for adding a sound from a saved audio file or from a link (an audio file or YouTube). */
function AddSoundForm({
    roomId,
    roomName,
    onDone,
    onFinished,
}: {
    roomId: string;
    roomName: string;
    onDone: () => void;
    onFinished: () => void;
}): JSX.Element {
    const client = useMatrixClientContext();
    const fileInput = useRef<HTMLInputElement>(null);
    const emojiInput = useRef<HTMLInputElement>(null);
    const [name, setName] = useState("");
    const [emoji, setEmoji] = useState<File | null>(null);
    const [source, setSource] = useState<Source>("file");
    const [file, setFile] = useState<File | null>(null);
    const [link, setLink] = useState("");
    const [start, setStart] = useState("");
    const [seconds, setSeconds] = useState("");
    const [dragging, setDragging] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const pickFile = (picked: File | undefined): void => {
        if (!picked) return;
        setFile(picked);
        setError(null);
        // Suggest a name from the file name if none was typed yet
        if (!name) {
            const suggested = picked.name
                .replace(/\.[^.]+$/, "")
                .toLowerCase()
                .replace(/[^a-z0-9_-]+/g, "-")
                .replace(/^-+|-+$/g, "")
                .slice(0, 32);
            setName(suggested);
        }
    };

    const ready = name.trim() !== "" && (source === "file" ? file !== null : link.trim() !== "");

    const onSubmit = async (e: FormEvent): Promise<void> => {
        e.preventDefault();
        if (!ready || busy) return;
        setBusy(true);
        setError(null);
        try {
            const emojiUrl = emoji ? await uploadSoundEmoji(client, emoji) : undefined;
            if (source === "file") await addSoundFromFile(client, roomId, name, file!, emojiUrl);
            else {
                await addSound(
                    client,
                    roomId,
                    name,
                    link,
                    start.trim() || undefined,
                    seconds.trim() || undefined,
                    emojiUrl,
                );
            }
            onDone();
        } catch (err) {
            setError(errorText(err));
            setBusy(false);
        }
    };

    return (
        <form className="mx_HolonetSoundboard" onSubmit={(e) => void onSubmit(e)}>
            <PanelHeader title={_t("holonet_soundboard|add_title")} roomName={roomName} onFinished={onFinished} />
            <div className="mx_HolonetSoundboard_form">
                <label className="mx_HolonetSoundboard_field">
                    <span>{_t("holonet_soundboard|name")}</span>
                    <input
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder={_t("holonet_soundboard|name_placeholder")}
                        maxLength={32}
                        autoFocus
                    />
                </label>
                <div
                    className="mx_HolonetSoundboard_tabs"
                    role="radiogroup"
                    aria-label={_t("holonet_soundboard|source")}
                >
                    {(["file", "link"] as const).map((value) => (
                        <button
                            key={value}
                            type="button"
                            role="radio"
                            aria-checked={source === value}
                            className={classNames({ mx_HolonetSoundboard_tabSelected: source === value })}
                            onClick={() => {
                                setSource(value);
                                setError(null);
                            }}
                        >
                            {value === "file" ? _t("holonet_soundboard|from_file") : _t("holonet_soundboard|from_link")}
                        </button>
                    ))}
                </div>
                {source === "file" ? (
                    <div
                        className={classNames("mx_HolonetSoundboard_drop", { mx_HolonetSoundboard_dragging: dragging })}
                        onDragOver={(e) => {
                            e.preventDefault();
                            setDragging(true);
                        }}
                        onDragLeave={() => setDragging(false)}
                        onDrop={(e) => {
                            e.preventDefault();
                            setDragging(false);
                            pickFile(e.dataTransfer.files[0]);
                        }}
                    >
                        {file ? (
                            <span className="mx_HolonetSoundboard_fileName">{file.name}</span>
                        ) : (
                            <span>{_t("holonet_soundboard|drop")}</span>
                        )}
                        <button
                            type="button"
                            className="mx_HolonetSoundboard_link"
                            onClick={() => fileInput.current?.click()}
                        >
                            {file ? _t("holonet_soundboard|choose_other") : _t("holonet_soundboard|choose")}
                        </button>
                        <span className="mx_HolonetSoundboard_hint">{_t("holonet_soundboard|file_hint")}</span>
                        <input
                            ref={fileInput}
                            type="file"
                            accept="audio/*"
                            hidden
                            data-testid="holonet-sound-file"
                            onChange={(e) => pickFile(e.target.files?.[0])}
                        />
                    </div>
                ) : (
                    <>
                        <label className="mx_HolonetSoundboard_field">
                            <span>{_t("holonet_soundboard|link")}</span>
                            <input
                                value={link}
                                onChange={(e) => setLink(e.target.value)}
                                placeholder="https://"
                                inputMode="url"
                            />
                        </label>
                        <div className="mx_HolonetSoundboard_pair">
                            <label className="mx_HolonetSoundboard_field">
                                <span>{_t("holonet_soundboard|start")}</span>
                                <input value={start} onChange={(e) => setStart(e.target.value)} placeholder="1:23" />
                            </label>
                            <label className="mx_HolonetSoundboard_field">
                                <span>{_t("holonet_soundboard|length")}</span>
                                <input value={seconds} onChange={(e) => setSeconds(e.target.value)} placeholder="10" />
                            </label>
                        </div>
                        <span className="mx_HolonetSoundboard_hint">
                            {_t("holonet_soundboard|link_hint", { max: MAX_SOUND_SECONDS })}
                        </span>
                    </>
                )}
                <div className="mx_HolonetSoundboard_field">
                    <span>{_t("holonet_soundboard|emoji_field")}</span>
                    <div className="mx_HolonetSoundboard_emojiPick">
                        {emoji && <span className="mx_HolonetSoundboard_fileName">{emoji.name}</span>}
                        <button
                            type="button"
                            className="mx_HolonetSoundboard_link"
                            onClick={() => emojiInput.current?.click()}
                        >
                            {emoji ? _t("holonet_soundboard|choose_other") : _t("holonet_soundboard|emoji_choose")}
                        </button>
                        {emoji && (
                            <button type="button" className="mx_HolonetSoundboard_link" onClick={() => setEmoji(null)}>
                                {_t("action|remove")}
                            </button>
                        )}
                    </div>
                    <span className="mx_HolonetSoundboard_hint">{_t("holonet_soundboard|emoji_hint")}</span>
                    <input
                        ref={emojiInput}
                        type="file"
                        accept={EMOJI_IMAGE_TYPES.join(",")}
                        hidden
                        data-testid="holonet-sound-emoji-new"
                        onChange={(e) => {
                            setEmoji(e.target.files?.[0] ?? null);
                            setError(null);
                        }}
                    />
                </div>
                {error && (
                    <p className="mx_HolonetSoundboard_error" role="alert">
                        {error}
                    </p>
                )}
                <div className="mx_HolonetSoundboard_actions">
                    <Button kind="tertiary" size="md" type="button" onClick={onDone} disabled={busy}>
                        {_t("action|cancel")}
                    </Button>
                    <Button kind="primary" size="md" type="submit" disabled={!ready || busy}>
                        {busy ? _t("holonet_soundboard|adding") : _t("holonet_soundboard|add")}
                    </Button>
                </div>
            </div>
        </form>
    );
}
