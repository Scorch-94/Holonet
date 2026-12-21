/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import React from "react";
import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, waitFor } from "test-utils-rtl";
import { stubClient } from "test-utils";
import { type MatrixClient, MatrixEvent, ClientEvent } from "matrix-js-sdk/src/matrix";
import userEvent from "@testing-library/user-event";

import { HolonetPhonePushPause } from "./HolonetPhonePushPause";
import MatrixClientContext from "../../../contexts/MatrixClientContext";
import { PHONE_PUSH_PAUSE_EVENT_TYPE, type PhonePushPauseContent } from "../../../holonet/phonePushPause";

describe("HolonetPhonePushPause", () => {
    let client: MatrixClient;
    let stored: PhonePushPauseContent | undefined;

    beforeEach(() => {
        client = stubClient();
        stored = undefined;
        vi.mocked(client.getAccountData).mockImplementation((type) =>
            type === PHONE_PUSH_PAUSE_EVENT_TYPE && stored
                ? new MatrixEvent({ type, content: stored as Record<string, unknown> })
                : undefined,
        );
        vi.mocked(client.setAccountData).mockImplementation(async (type, content) => {
            stored = content as PhonePushPauseContent;
            client.emit(
                ClientEvent.AccountData,
                new MatrixEvent({ type, content: stored as Record<string, unknown> }),
                undefined as unknown as MatrixEvent,
            );
            return {};
        });
        client.getPushers = vi.fn().mockResolvedValue({ pushers: [] });
    });

    const renderIt = (): ReturnType<typeof render> =>
        render(
            <MatrixClientContext.Provider value={client}>
                <HolonetPhonePushPause />
            </MatrixClientContext.Provider>,
        );

    it("is on by default and can be switched off", async () => {
        vi.mocked(client.doesServerSupportUnstableFeature).mockResolvedValue(true);
        renderIt();
        const toggle = screen.getByRole("switch", { name: "No phone notifications while I'm on my computer" });
        expect(toggle).toBeChecked();
        expect(screen.getByText(/after 5 minutes/)).toBeInTheDocument();

        await userEvent.click(toggle);
        await waitFor(() => expect(stored?.enabled).toBe(false));
        expect(toggle).not.toBeChecked();
    });

    it("says when the server can't do it", async () => {
        vi.mocked(client.doesServerSupportUnstableFeature).mockResolvedValue(false);
        renderIt();
        expect(await screen.findByText(/Your server can't do this yet/)).toBeInTheDocument();
        expect(screen.getByRole("switch")).toBeDisabled();
    });
});
