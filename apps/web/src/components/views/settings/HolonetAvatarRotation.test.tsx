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

import { HolonetAvatarRotation } from "./HolonetAvatarRotation";
import MatrixClientContext from "../../../contexts/MatrixClientContext";
import { AVATAR_ROTATION_EVENT_TYPE, type AvatarRotationContent } from "../../../holonet/avatarRotation";
import { AVATAR_STYLE_PROFILE_KEY, clearAvatarStyleCache } from "../../../holonet/avatarStyle";
import Modal from "../../../Modal";

describe("HolonetAvatarRotation", () => {
    let client: MatrixClient;
    let stored: AvatarRotationContent | undefined;

    const setStored = (content: AvatarRotationContent): void => {
        stored = content;
        client.emit(
            ClientEvent.AccountData,
            new MatrixEvent({ type: AVATAR_ROTATION_EVENT_TYPE, content }),
            undefined as unknown as MatrixEvent,
        );
    };

    beforeEach(() => {
        client = stubClient();
        stored = undefined;
        vi.mocked(client.getAccountData).mockImplementation((type) =>
            type === AVATAR_ROTATION_EVENT_TYPE && stored
                ? new MatrixEvent({ type, content: stored as Record<string, unknown> })
                : undefined,
        );
        vi.mocked(client.setAccountData).mockImplementation(async (_type, content) => {
            setStored(content as AvatarRotationContent);
            return {};
        });
        client.setAvatarUrl = vi.fn().mockResolvedValue({});
    });

    const renderIt = (): ReturnType<typeof render> =>
        render(
            <MatrixClientContext.Provider value={client}>
                <HolonetAvatarRotation />
            </MatrixClientContext.Provider>,
        );

    it("starts empty with the toggle off until two pictures are added", () => {
        renderIt();
        expect(screen.getByText("0 of 20 pictures")).toBeInTheDocument();
        expect(screen.getByRole("switch", { name: "Rotate profile pictures" })).toBeDisabled();
        expect(screen.getByRole("radio", { name: "Every 30 minutes" })).toBeChecked();
    });

    it("uploads chosen pictures and adds them", async () => {
        let n = 0;
        vi.mocked(client.uploadContent).mockImplementation(async () => ({ content_uri: `mxc://hs/up${n++}` }));
        renderIt();
        const files = [
            new File(["a"], "a.png", { type: "image/png" }),
            new File(["b"], "b.gif", { type: "image/gif" }),
        ];
        await userEvent.upload(screen.getByTestId("holonet-avatar-rotation-input"), files);
        await waitFor(() => expect(screen.getByText("2 of 20 pictures")).toBeInTheDocument());
        expect(stored?.pictures).toEqual(["mxc://hs/up0", "mxc://hs/up1"]);
        expect(screen.getByRole("img", { name: "Picture 2" })).toBeInTheDocument();
    });

    it("turns on, changes the interval and removes pictures", async () => {
        stored = { pictures: ["mxc://hs/a", "mxc://hs/b"] };
        renderIt();

        await userEvent.click(screen.getByRole("switch", { name: "Rotate profile pictures" }));
        expect(client.setAvatarUrl).toHaveBeenCalledWith("mxc://hs/a");
        await waitFor(() => expect(screen.getByRole("switch", { name: "Rotate profile pictures" })).toBeChecked());

        await userEvent.click(screen.getByRole("radio", { name: "Every hour" }));
        expect(stored?.interval_minutes).toBe(60);
        await userEvent.click(screen.getByRole("radio", { name: "Every 15 minutes" }));
        expect(stored?.interval_minutes).toBe(15);

        await userEvent.click(screen.getByRole("button", { name: "Remove picture 1" }));
        await waitFor(() => expect(screen.getByText("1 of 20 pictures")).toBeInTheDocument());
        expect(stored).toMatchObject({ pictures: ["mxc://hs/b"], enabled: false });
    });

    it("hides the add button when full", () => {
        stored = { pictures: Array.from({ length: 20 }, (_, i) => `mxc://hs/p${i}`) };
        renderIt();
        expect(screen.queryByRole("button", { name: "Add pictures" })).not.toBeInTheDocument();
    });

    it("shows each picture in your shape and framing, and opens the framing dialog for it", async () => {
        clearAvatarStyleCache();
        client.getExtendedProfile = vi.fn().mockResolvedValue({
            [AVATAR_STYLE_PROFILE_KEY]: {
                shape: "hexagon",
                framing: { "example.org/b": { x: 20, y: 30, zoom: 2 } },
            },
        });
        const spy = vi.spyOn(Modal, "createDialog").mockReturnValue({} as ReturnType<typeof Modal.createDialog>);
        setStored({ pictures: ["mxc://example.org/a", "mxc://example.org/b"], interval_minutes: 30, enabled: false });
        renderIt();

        const second = screen.getByRole("button", { name: "Frame picture 2" });
        await waitFor(() => expect(second).toHaveAttribute("data-holonet-shape", "hexagon"));
        expect(second).toHaveAttribute("data-holonet-framed", "true");
        expect(screen.getByRole("button", { name: "Frame picture 1" })).not.toHaveAttribute("data-holonet-framed");

        await userEvent.click(second);
        await waitFor(() => expect(spy).toHaveBeenCalled());
        expect(spy.mock.calls[0][1]).toMatchObject({
            mxc: "mxc://example.org/b",
            shape: "hexagon",
            framing: { x: 20, y: 30, zoom: 2 },
        });
        spy.mockRestore();
    });
});
