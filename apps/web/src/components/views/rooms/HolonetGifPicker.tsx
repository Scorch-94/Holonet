/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useCallback, useEffect, useRef, useState } from "react";
import { logger } from "matrix-js-sdk/src/logger";

import { _t } from "../../../languageHandler";
import { type HolonetGif, searchGifs } from "../../../holonet/gifSearch";

/** How long to wait after the last key press before searching. */
const SEARCH_DELAY_MS = 300;

interface Props {
    /** KLIPY app key. */
    apiKey: string;
    /** Called with the GIF the user picked. */
    onChoose: (gif: HolonetGif) => void;
}

/**
 * The GIF picker opened from the composer's GIF button: a search box over a grid of GIFs. Shows trending GIFs until
 * the user types, and loads more as they scroll to the bottom.
 */
export function HolonetGifPicker({ apiKey, onChoose }: Props): JSX.Element {
    const [query, setQuery] = useState("");
    const [gifs, setGifs] = useState<HolonetGif[]>([]);
    const [page, setPage] = useState(1);
    const [hasNext, setHasNext] = useState(false);
    const [loading, setLoading] = useState(true);
    const [failed, setFailed] = useState(false);
    const listRef = useRef<HTMLDivElement>(null);

    // Fetch a page whenever the query or page changes. A new query waits briefly so we don't search on every key.
    useEffect(() => {
        const controller = new AbortController();
        setLoading(true);
        setFailed(false);
        const timer = window.setTimeout(
            async () => {
                try {
                    const result = await searchGifs(apiKey, query, page, controller.signal);
                    setGifs((previous) => (page === 1 ? result.gifs : [...previous, ...result.gifs]));
                    setHasNext(result.hasNext);
                } catch (e) {
                    if (controller.signal.aborted) return;
                    logger.warn("Holonet: GIF search failed", e);
                    setFailed(true);
                }
                if (!controller.signal.aborted) setLoading(false);
            },
            page === 1 ? SEARCH_DELAY_MS : 0,
        );
        return () => {
            window.clearTimeout(timer);
            controller.abort();
        };
    }, [apiKey, query, page]);

    const onQueryChange = (ev: React.ChangeEvent<HTMLInputElement>): void => {
        setQuery(ev.target.value);
        setPage(1);
        listRef.current?.scrollTo?.({ top: 0 });
    };

    const onScroll = useCallback((): void => {
        const list = listRef.current;
        if (!list || loading || !hasNext) return;
        if (list.scrollTop + list.clientHeight >= list.scrollHeight - 200) setPage((p) => p + 1);
    }, [loading, hasNext]);

    let status: string | undefined;
    if (failed) status = _t("holonet_gifs|error");
    else if (!loading && gifs.length === 0) status = _t("holonet_gifs|no_results");
    else if (loading && gifs.length === 0) status = _t("holonet_gifs|loading");

    return (
        <div className="mx_HolonetGifPicker">
            <input
                className="mx_HolonetGifPicker_search"
                type="search"
                value={query}
                onChange={onQueryChange}
                placeholder={_t("holonet_gifs|search_placeholder")}
                aria-label={_t("holonet_gifs|search_placeholder")}
                autoFocus
            />
            <div className="mx_HolonetGifPicker_list" ref={listRef} onScroll={onScroll}>
                {status ? (
                    <div className="mx_HolonetGifPicker_status" role="status">
                        {status}
                    </div>
                ) : (
                    <div className="mx_HolonetGifPicker_grid">
                        {gifs.map((gif) => (
                            <button
                                key={gif.id}
                                className="mx_HolonetGifPicker_gif"
                                onClick={() => onChoose(gif)}
                                title={gif.title}
                                style={{ aspectRatio: `${gif.width} / ${gif.height}` }}
                            >
                                <img src={gif.previewUrl} alt={gif.title} loading="lazy" />
                            </button>
                        ))}
                    </div>
                )}
            </div>
            {/* KLIPY asks apps using its API to credit it. */}
            <div className="mx_HolonetGifPicker_attribution">{_t("holonet_gifs|powered_by")}</div>
        </div>
    );
}
