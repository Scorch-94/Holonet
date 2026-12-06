/*
 * Copyright 2026 Holonet contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
 * Please see LICENSE files in the repository root for full details.
 */

import React, { type JSX } from "react";
import { Avatar, Text } from "@vector-im/compound-web";

import styles from "./CallParticipantsView.module.css";

/**
 * A person currently in a room's call, as shown under the room in the room list.
 */
export interface CallParticipant {
    /** The participant's Matrix user ID */
    id: string;
    /** Their display name */
    name: string;
    /** HTTP URL of their avatar thumbnail, if they have one */
    avatarUrl?: string;
}

/**
 * Props for {@link CallParticipantsView}.
 */
export interface CallParticipantsViewProps {
    /** The people in the call, in display order */
    participants: CallParticipant[];
    /** HTTP URL of a GIF or image to show above the people, if the room has one */
    bannerUrl?: string;
}

/**
 * Lists the people in a room's call under the room in the room list, like a voice channel, with
 * the room's call banner (a GIF or image) above them if it has one.
 *
 * Hidden from assistive technology because the room row already announces the ongoing call, and
 * a list inside the room list's grid would break its structure.
 */
export function CallParticipantsView({
    participants,
    bannerUrl,
}: Readonly<CallParticipantsViewProps>): JSX.Element | null {
    if (participants.length === 0) return null;

    return (
        <ul className={styles.callParticipants} aria-hidden={true} data-testid="call-participants">
            {bannerUrl && (
                <li className={styles.banner}>
                    <img src={bannerUrl} alt="" loading="lazy" data-testid="call-banner" />
                </li>
            )}
            {participants.map((participant) => (
                <li key={participant.id} className={styles.participant} title={participant.id}>
                    <Avatar
                        id={participant.id}
                        name={participant.name}
                        src={participant.avatarUrl}
                        type="round"
                        size="20px"
                    />
                    <Text as="span" size="sm" className={styles.name}>
                        {participant.name}
                    </Text>
                </li>
            ))}
        </ul>
    );
}
