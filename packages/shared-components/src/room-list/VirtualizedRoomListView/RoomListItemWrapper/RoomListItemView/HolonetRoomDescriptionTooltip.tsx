/*
 * Copyright 2026 Holonet contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
 * Please see LICENSE files in the repository root for full details.
 */

import React, { cloneElement, type JSX, type ReactElement, type Ref } from "react";
import { Tooltip } from "@vector-im/compound-web";
import { useMergeRefs } from "react-merge-refs";

/** Longest a room description bar gets before it wraps, so it stays a short bar beside the room list. */
const MAX_WIDTH = "320px";
/** Lines of the description shown before it is cut off with an ellipsis. */
const MAX_LINES = 3;

/**
 * Props for {@link HolonetRoomDescriptionTooltip}.
 * Any other props (for example the ones the right-click menu adds to its trigger) are passed on to the child.
 */
export interface HolonetRoomDescriptionTooltipProps extends Record<string, unknown> {
    /** What the room is for (its topic). Nothing is shown when this is empty. */
    description?: string;
    /** The room's row. */
    children: ReactElement<Record<string, unknown>>;
    ref?: Ref<Element>;
}

/**
 * Holonet: shows a bar beside a room in the room list, while it is hovered or focused, saying what the room is for.
 *
 * Compound's Tooltip doesn't pass on props given to it, so this sits between the right-click menu (which gives its
 * trigger props and a ref) and the room's row, and hands those on to the row.
 */
export function HolonetRoomDescriptionTooltip({
    description,
    children,
    ref,
    ...props
}: HolonetRoomDescriptionTooltipProps): JSX.Element {
    const childRef = (children.props as { ref?: Ref<Element> }).ref;
    const mergedRef = useMergeRefs([ref, childRef]);
    const row = cloneElement(children, { ...mergeProps(children.props, props), ref: mergedRef });

    return (
        <Tooltip
            description={description ?? ""}
            disabled={!description}
            placement="right"
            maxWidth={MAX_WIDTH}
            maxLines={MAX_LINES}
        >
            {row}
        </Tooltip>
    );
}

/**
 * Merges extra props onto a child's props, the way Radix's `asChild` does: event handlers that both define
 * (`onSomething`) are both called, the child's first; class names are joined and styles combined; for anything else
 * the child's own prop wins.
 */
function mergeProps(childProps: Record<string, unknown>, extra: Record<string, unknown>): Record<string, unknown> {
    const merged: Record<string, unknown> = { ...extra, ...childProps };
    for (const [key, value] of Object.entries(extra)) {
        const own = childProps[key];
        if (/^on[A-Z]/.test(key) && typeof own === "function" && typeof value === "function") {
            merged[key] = (...args: unknown[]): void => {
                own(...args);
                value(...args);
            };
        } else if (key === "className" && own && value) {
            merged[key] = `${value} ${own}`;
        } else if (key === "style" && own && value) {
            merged[key] = { ...(value as object), ...(own as object) };
        } else if (own === undefined) {
            merged[key] = value;
        }
    }
    return merged;
}
