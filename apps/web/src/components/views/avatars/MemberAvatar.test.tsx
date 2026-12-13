/*
Copyright 2024 New Vector Ltd.
Copyright 2022 The Matrix.org Foundation C.I.C.

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { vi, describe, it, expect, beforeEach } from "vitest";
import { getByTestId, render, waitFor } from "test-utils-rtl";
import { type MatrixClient, PendingEventOrdering, Room, RoomMember } from "matrix-js-sdk/src/matrix";
import React, { type ComponentProps } from "react";
import { getRoomContext } from "test-utils/room";
import { stubClient } from "test-utils/test-utils";

import MemberAvatar from "./MemberAvatar";
import { MatrixClientPeg } from "../../../MatrixClientPeg";
import SettingsStore from "../../../settings/SettingsStore";
import { ScopedRoomContextProvider } from "../../../contexts/ScopedRoomContext.tsx";

describe("MemberAvatar", () => {
    const ROOM_ID = "roomId";

    let mockClient: MatrixClient;
    let room: Room;
    let member: RoomMember;

    function getComponent(props: Partial<ComponentProps<typeof MemberAvatar>>) {
        return (
            <ScopedRoomContextProvider {...getRoomContext(room, {})}>
                <MemberAvatar member={null} size="35px" {...props} />
            </ScopedRoomContextProvider>
        );
    }

    beforeEach(() => {
        vi.clearAllMocks();

        stubClient();
        mockClient = vi.mocked(MatrixClientPeg.safeGet());

        room = new Room(ROOM_ID, mockClient, mockClient.getUserId() ?? "", {
            pendingEventOrdering: PendingEventOrdering.Detached,
        });

        member = new RoomMember(ROOM_ID, "@bob:example.org");
        vi.spyOn(room, "getMember").mockReturnValue(member);
        vi.spyOn(member, "getMxcAvatarUrl").mockReturnValue("http://placekitten.com/400/400");
    });

    it("shows an avatar for useOnlyCurrentProfiles", async () => {
        vi.spyOn(SettingsStore, "getValue").mockImplementation((settingName: string) => {
            return settingName === "useOnlyCurrentProfiles";
        });

        const { container } = render(getComponent({}));

        let avatar: HTMLElement;
        await waitFor(() => {
            avatar = getByTestId(container, "avatar-img");
            expect(avatar).toBeInTheDocument();
        });

        expect(avatar!.getAttribute("src")).not.toBe("");
    });

    describe("animated", () => {
        beforeEach(() => {
            vi.spyOn(member, "getMxcAvatarUrl").mockReturnValue("mxc://example.org/animated");
            member.name = "Bob";
        });

        it("requests a thumbnail by default", () => {
            const { container } = render(getComponent({ member }));
            expect(getByTestId(container, "avatar-img")).toBeInTheDocument();
            expect(mockClient.mxcUrlToHttp).toHaveBeenCalledWith(
                "mxc://example.org/animated",
                expect.any(Number),
                expect.any(Number),
                "crop",
                false,
                true,
            );
            expect(mockClient.mxcUrlToHttp).not.toHaveBeenCalledWith(
                "mxc://example.org/animated",
                undefined,
                undefined,
                undefined,
                false,
                true,
            );
        });

        it("requests the original media so GIFs can play", () => {
            vi.mocked(mockClient.mxcUrlToHttp).mockImplementation((mxc, width) =>
                width === undefined ? "https://example.org/original.gif" : "https://example.org/thumbnail.png",
            );

            const { container } = render(getComponent({ member, animated: true }));

            expect(getByTestId(container, "avatar-img").querySelector("img")?.getAttribute("src") ?? "").toBe(
                "https://example.org/original.gif",
            );
        });
    });
});
