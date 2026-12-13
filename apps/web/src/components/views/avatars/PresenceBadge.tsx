/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useId } from "react";
import classNames from "classnames";
import { UnstableValue } from "matrix-js-sdk/src/NamespacedValue";

/**
 * The presence states a badge can show.
 */
export type PresenceBadgeState = "online" | "unavailable" | "offline" | "busy";

const BUSY_PRESENCE_NAME = new UnstableValue("busy", "org.matrix.msc3026.busy");

/**
 * Map a presence string from the wire (or from our own Presence enum) to a badge state.
 * Returns null for states we don't know how to draw.
 */
export function toPresenceBadgeState(state: string | null | undefined): PresenceBadgeState | null {
    switch (state) {
        case "online":
            return "online";
        case "unavailable":
        case "io.element.unreachable":
            return "unavailable";
        case "offline":
            return "offline";
        default:
            return state && BUSY_PRESENCE_NAME.matches(state) ? "busy" : null;
    }
}

interface Props extends Omit<React.SVGProps<SVGSVGElement>, "width" | "height" | "viewBox"> {
    /** Which presence state to draw. */
    state: PresenceBadgeState;
    /** Diameter of the badge in pixels. */
    size?: number;
}

/**
 * A small presence badge for the corner of an avatar:
 * a green dot for online, an amber crescent moon for unavailable,
 * a grey hollow ring for offline and a red dot with a bar for busy.
 */
export function PresenceBadge({ state, size = 10, className, "aria-label": ariaLabel, ...rest }: Props): JSX.Element {
    const maskId = `mx_PresenceBadge_mask_${useId().replace(/:/g, "")}`;

    let shape: JSX.Element;
    switch (state) {
        case "online":
            shape = <circle cx="8" cy="8" r="8" fill="currentColor" />;
            break;
        case "offline":
            shape = <circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" strokeWidth="4" />;
            break;
        case "unavailable":
            shape = (
                <>
                    <mask id={maskId}>
                        <rect width="16" height="16" fill="white" />
                        <circle cx="3.5" cy="3.5" r="6" fill="black" />
                    </mask>
                    <circle cx="8" cy="8" r="8" fill="currentColor" mask={`url(#${maskId})`} />
                </>
            );
            break;
        case "busy":
            shape = (
                <>
                    <mask id={maskId}>
                        <rect width="16" height="16" fill="white" />
                        <rect x="3.5" y="6.5" width="9" height="3" rx="1.5" fill="black" />
                    </mask>
                    <circle cx="8" cy="8" r="8" fill="currentColor" mask={`url(#${maskId})`} />
                </>
            );
            break;
    }

    return (
        <svg
            {...rest}
            className={classNames("mx_PresenceBadge", `mx_PresenceBadge_${state}`, className)}
            width={size}
            height={size}
            viewBox="0 0 16 16"
            role={ariaLabel ? "img" : undefined}
            aria-label={ariaLabel}
            aria-hidden={ariaLabel ? undefined : true}
        >
            {shape}
        </svg>
    );
}
