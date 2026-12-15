/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, type FormEvent, useCallback, useRef, useState } from "react";
import classNames from "classnames";
import { Button, IconButton } from "@vector-im/compound-web";
import {
    CloseIcon,
    FavouriteIcon,
    FavouriteSolidIcon,
    PlaySolidIcon,
    PlusIcon,
} from "@vector-im/compound-design-tokens/assets/web/icons";

import { _t, UserFriendlyError } from "../../../../languageHandler";
import { useMatrixClientContext } from "../../../../contexts/MatrixClientContext";
import { useRoomState } from "../../../../hooks/useRoomState";
import { useAccountData } from "../../../../hooks/useAccountData";
import {
    addSound,
    addSoundFromFile,
    canLetEveryoneAddSounds,
    letEveryoneAddSounds,
    listSounds,
    MAX_SOUND_SECONDS,
    playSound,
    SOUND_EVENT_TYPE,
} from "../../../../holonet/sounds";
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
    /** The room whose soundboard to show: the room of your call, or else the room you're looking at. */
    roomId: string;
    /** Closes the panel. */
    onFinished: () => void;
}

/**
 * Holonet: the soundboard panel opened from the status bar. Lists the room's sounds with your starred ones first,
 * plays them into the call, and adds new ones from a saved file or a link.
 */
export function HolonetSoundboardPanel({ roomId, onFinished }: Props): JSX.Element {
    const client = useMatrixClientContext();
    const room = client.getRoom(roomId) ?? undefined;
    const sounds = useRoomState(room, () => (room ? listSounds(room) : [])) ?? [];
    const canAdd =
        useRoomState(room, (state) => state.maySendStateEvent(SOUND_EVENT_TYPE, client.getSafeUserId())) ?? false;
    const canOpenToEveryone =
        useRoomState(room, () => (room ? canLetEveryoneAddSounds(room, client.getSafeUserId()) : false)) ?? false;
    const favourites = favouritesIn(useAccountData<SoundFavourites>(client, SOUND_FAVOURITES_EVENT_TYPE), roomId);

    const [adding, setAdding] = useState(false);
    const [query, setQuery] = useState("");
    const [error, setError] = useState<string | null>(null);
    const [playing, setPlaying] = useState<string | null>(null);

    const play = useCallback(
        async (name: string): Promise<void> => {
            if (!room) return;
            setError(null);
            setPlaying(name);
            try {
                await playSound(client, room, name);
            } catch (e) {
                setError(errorText(e));
            } finally {
                setPlaying((current) => (current === name ? null : current));
            }
        },
        [client, room],
    );

    const [opening, setOpening] = useState(false);
    const openToEveryone = useCallback(async (): Promise<void> => {
        if (!room) return;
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
                </button>
                <IconButton
                    size="28px"
                    className={classNames("mx_HolonetSoundboard_star", { mx_HolonetSoundboard_starred: favourite })}
                    onClick={() => toggleFavourite(name, !favourite)}
                    aria-label={starLabel}
                    aria-pressed={favourite}
                >
                    {favourite ? <FavouriteSolidIcon /> : <FavouriteIcon />}
                </IconButton>
            </li>
        );
    };

    const roomName = room?.name ?? "";

    if (adding) {
        return (
            <AddSoundForm roomId={roomId} roomName={roomName} onDone={() => setAdding(false)} onFinished={onFinished} />
        );
    }

    return (
        <div className="mx_HolonetSoundboard">
            <PanelHeader title={_t("holonet_soundboard|title")} roomName={roomName} onFinished={onFinished} />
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
    const [name, setName] = useState("");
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
            if (source === "file") await addSoundFromFile(client, roomId, name, file!);
            else await addSound(client, roomId, name, link, start.trim() || undefined, seconds.trim() || undefined);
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
