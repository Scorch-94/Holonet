/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { vi, describe, it, expect, beforeEach } from "vitest";
import React from "react";
import { fireEvent, render, screen, waitFor, within } from "test-utils-rtl";
import { createTestClient, mkEvent, withClientContextRenderOptions } from "test-utils";
import userEvent from "@testing-library/user-event";
import { EventType, type MatrixClient, MatrixEvent, Room } from "matrix-js-sdk/src/matrix";

import { HolonetSoundboardPanel } from "./HolonetSoundboardPanel";
import { SOUND_EVENT_TYPE } from "../../../../holonet/sounds";
import { SOUND_FAVOURITES_EVENT_TYPE } from "../../../../holonet/soundFavourites";
import { createSoundboardRoom, findSoundboardRoom, joinSoundboardRoom } from "../../../../holonet/soundboardRoom";

vi.mock("../../../../holonet/soundboardRoom", () => ({
    findSoundboardRoom: vi.fn(),
    joinSoundboardRoom: vi.fn(),
    createSoundboardRoom: vi.fn(),
}));

const ROOM_ID = "!room:example.org";

describe("<HolonetSoundboardPanel />", () => {
    let client: MatrixClient;
    let room: Room;
    const onFinished = vi.fn();

    const addSoundState = (name: string): void => {
        room.currentState.setStateEvents([
            mkEvent({
                event: true,
                type: SOUND_EVENT_TYPE,
                room: ROOM_ID,
                user: client.getSafeUserId(),
                skey: name,
                content: { url: `mxc://example.org/${name}` },
            }),
        ]);
    };

    beforeEach(() => {
        client = createTestClient();
        room = new Room(ROOM_ID, client, client.getSafeUserId());
        room.name = "Outlander Club";
        vi.mocked(client.getRoom).mockImplementation((id) => (id === ROOM_ID ? room : null));
        vi.mocked(findSoundboardRoom).mockReturnValue(room);
        vi.spyOn(room.currentState, "maySendStateEvent").mockReturnValue(true);
        ["quack", "airhorn", "cackle", "bonk"].forEach(addSoundState);
        vi.mocked(client.getAccountData).mockImplementation((type) =>
            type === SOUND_FAVOURITES_EVENT_TYPE
                ? new MatrixEvent({ type, content: { rooms: { [ROOM_ID]: ["quack"] } } })
                : undefined,
        );
    });

    const renderPanel = () =>
        render(<HolonetSoundboardPanel onFinished={onFinished} />, withClientContextRenderOptions(client));

    it("lists favourites first, then the rest alphabetically", () => {
        renderPanel();
        const names = screen.getAllByRole("button", { name: /^Play / }).map((b) => b.textContent);
        expect(names).toEqual(["quack", "airhorn", "bonk", "cackle"]);
        expect(screen.getByRole("heading", { name: "Favourites" })).toBeInTheDocument();
    });

    it("filters sounds by search", async () => {
        renderPanel();
        await userEvent.type(screen.getByRole("searchbox", { name: "Search sounds" }), "ckl");
        const names = screen.getAllByRole("button", { name: /^Play / }).map((b) => b.textContent);
        expect(names).toEqual(["cackle"]);
    });

    it("stars and unstars sounds in account data", async () => {
        renderPanel();
        await userEvent.click(screen.getByRole("button", { name: "Favourite bonk" }));
        expect(client.setAccountData).toHaveBeenCalledWith(SOUND_FAVOURITES_EVENT_TYPE, {
            rooms: { [ROOM_ID]: ["quack", "bonk"] },
        });
        await userEvent.click(screen.getByRole("button", { name: "Remove quack from favourites" }));
        expect(client.setAccountData).toHaveBeenLastCalledWith(SOUND_FAVOURITES_EVENT_TYPE, { rooms: {} });
    });

    it("offers to set up the soundboard when it doesn't exist, and opens it once made", async () => {
        vi.mocked(findSoundboardRoom).mockReturnValue(null);
        vi.mocked(joinSoundboardRoom).mockResolvedValue(null);
        vi.mocked(createSoundboardRoom).mockResolvedValue(ROOM_ID);
        renderPanel();
        await userEvent.click(await screen.findByRole("button", { name: "Set up the soundboard" }));
        expect(createSoundboardRoom).toHaveBeenCalledWith(client);
        expect(await screen.findByRole("button", { name: "Play bonk" })).toBeInTheDocument();
    });

    it("joins the soundboard room when you haven't yet", async () => {
        vi.mocked(findSoundboardRoom).mockReturnValue(null);
        vi.mocked(joinSoundboardRoom).mockResolvedValue(room);
        renderPanel();
        expect(await screen.findByRole("button", { name: "Play bonk" })).toBeInTheDocument();
    });

    it("lets admins remove sounds, and only admins", async () => {
        const { unmount } = renderPanel();
        await userEvent.click(screen.getByRole("button", { name: "Remove bonk" }));
        expect(client.sendStateEvent).toHaveBeenCalledWith(ROOM_ID, SOUND_EVENT_TYPE, {}, "bonk");
        unmount();

        vi.mocked(room.currentState.maySendStateEvent).mockImplementation((type) => type === SOUND_EVENT_TYPE);
        renderPanel();
        expect(screen.queryByRole("button", { name: "Remove bonk" })).not.toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Add sound" })).toBeInTheDocument();
    });

    it("has a volume slider that remembers the volume", () => {
        localStorage.removeItem("holonet_sound_volume");
        const { unmount } = renderPanel();
        const slider = screen.getByRole("slider", { name: /Sound volume/ });
        expect(slider).toHaveValue("70");

        fireEvent.change(slider, { target: { value: "35" } });
        expect(screen.getByText("35%")).toBeInTheDocument();
        expect(localStorage.getItem("holonet_sound_volume")).toBe("0.35");
        unmount();

        renderPanel();
        expect(screen.getByRole("slider", { name: /Sound volume/ })).toHaveValue("35");
        localStorage.removeItem("holonet_sound_volume");
    });

    it("says to join the call when playing outside one", async () => {
        renderPanel();
        await userEvent.click(screen.getByRole("button", { name: "Play bonk" }));
        expect(await screen.findByRole("alert")).toHaveTextContent(/Join this room's call/);
        expect(screen.getByText("Join a call to play sounds")).toBeInTheDocument();
    });

    it("explains why adding is unavailable when you can't change the soundboard", () => {
        vi.mocked(room.currentState.maySendStateEvent).mockReturnValue(false);
        renderPanel();
        expect(screen.queryByRole("button", { name: "Add sound" })).not.toBeInTheDocument();
        expect(screen.getByText(/Only moderators can add sounds/)).toBeInTheDocument();
    });

    it("lets an admin open adding sounds to everyone", async () => {
        room.currentState.setStateEvents([
            mkEvent({
                event: true,
                type: EventType.RoomPowerLevels,
                room: ROOM_ID,
                user: client.getSafeUserId(),
                skey: "",
                content: { users: { [client.getSafeUserId()]: 100 }, state_default: 50, events: { "m.room.name": 50 } },
            }),
        ]);
        renderPanel();
        await userEvent.click(screen.getByRole("button", { name: "Let everyone add sounds" }));
        expect(client.sendStateEvent).toHaveBeenCalledWith(
            ROOM_ID,
            EventType.RoomPowerLevels,
            {
                users: { [client.getSafeUserId()]: 100 },
                state_default: 50,
                events: { "m.room.name": 50, [SOUND_EVENT_TYPE]: 0 },
            },
            "",
        );
    });

    it("adds a sound from a saved file", async () => {
        vi.mocked(client.uploadContent).mockResolvedValue({ content_uri: "mxc://example.org/new" });
        renderPanel();
        await userEvent.click(screen.getByRole("button", { name: "Add sound" }));

        const file = new File(["OggS"], "Big Bonk!.ogg", { type: "audio/ogg" });
        await userEvent.upload(screen.getByTestId("holonet-sound-file"), file);
        expect(screen.getByRole("textbox", { name: "Name" })).toHaveValue("big-bonk");

        await userEvent.click(screen.getByRole("button", { name: "Add sound" }));
        await waitFor(() =>
            expect(client.sendStateEvent).toHaveBeenCalledWith(
                ROOM_ID,
                SOUND_EVENT_TYPE,
                { url: "mxc://example.org/new" },
                "big-bonk",
            ),
        );
        expect(await screen.findByRole("heading", { name: "Soundboard" })).toBeInTheDocument();
    });

    it("adds a sound with a sound emoji picture", async () => {
        vi.mocked(client.uploadContent)
            .mockResolvedValueOnce({ content_uri: "mxc://example.org/pic" })
            .mockResolvedValueOnce({ content_uri: "mxc://example.org/new" });
        renderPanel();
        await userEvent.click(screen.getByRole("button", { name: "Add sound" }));

        await userEvent.upload(
            screen.getByTestId("holonet-sound-file"),
            new File(["OggS"], "zap.ogg", { type: "audio/ogg" }),
        );
        await userEvent.upload(
            screen.getByTestId("holonet-sound-emoji-new"),
            new File(["png"], "zap.png", { type: "image/png" }),
        );
        expect(screen.getByText("zap.png")).toBeInTheDocument();

        await userEvent.click(screen.getByRole("button", { name: "Add sound" }));
        await waitFor(() =>
            expect(client.sendStateEvent).toHaveBeenCalledWith(
                ROOM_ID,
                SOUND_EVENT_TYPE,
                { url: "mxc://example.org/new", emoji: "mxc://example.org/pic" },
                "zap",
            ),
        );
    });

    it("lets whoever added a sound make it a sound emoji, and take it out again", async () => {
        vi.mocked(client.uploadContent).mockResolvedValue({ content_uri: "mxc://example.org/pic" });
        const { unmount } = renderPanel();
        await userEvent.click(screen.getByRole("button", { name: "Make bonk a sound emoji in calls" }));
        await userEvent.upload(
            screen.getByTestId("holonet-sound-emoji-file"),
            new File(["png"], "bonk.png", { type: "image/png" }),
        );
        await waitFor(() =>
            expect(client.sendStateEvent).toHaveBeenCalledWith(
                ROOM_ID,
                SOUND_EVENT_TYPE,
                { url: "mxc://example.org/bonk", emoji: "mxc://example.org/pic" },
                "bonk",
            ),
        );
        unmount();

        room.currentState.setStateEvents([
            mkEvent({
                event: true,
                type: SOUND_EVENT_TYPE,
                room: ROOM_ID,
                user: client.getSafeUserId(),
                skey: "bonk",
                content: { url: "mxc://example.org/bonk", emoji: "mxc://example.org/pic" },
            }),
        ]);
        renderPanel();
        await userEvent.click(screen.getByRole("button", { name: "Take bonk out of the reaction menu in calls" }));
        expect(client.sendStateEvent).toHaveBeenLastCalledWith(
            ROOM_ID,
            SOUND_EVENT_TYPE,
            { url: "mxc://example.org/bonk" },
            "bonk",
        );
    });

    it("doesn't let other people change a sound's emoji", () => {
        vi.mocked(room.currentState.maySendStateEvent).mockImplementation((type) => type === SOUND_EVENT_TYPE);
        room.currentState.setStateEvents([
            mkEvent({
                event: true,
                type: SOUND_EVENT_TYPE,
                room: ROOM_ID,
                user: "@someone:example.org",
                skey: "bonk",
                content: { url: "mxc://example.org/bonk" },
            }),
        ]);
        renderPanel();
        expect(screen.queryByRole("button", { name: "Make bonk a sound emoji in calls" })).not.toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Make quack a sound emoji in calls" })).toBeInTheDocument();
    });

    it("adds a sound from a link, passing the YouTube start and length", async () => {
        renderPanel();
        await userEvent.click(screen.getByRole("button", { name: "Add sound" }));
        await userEvent.type(screen.getByRole("textbox", { name: "Name" }), "mxcsound");
        await userEvent.click(screen.getByRole("radio", { name: "From a link" }));
        const form = screen.getByRole("heading", { name: "Add a sound" }).closest("form")!;
        await userEvent.type(within(form).getByRole("textbox", { name: /Link/ }), "mxc://example.org/x");
        await userEvent.click(within(form).getByRole("button", { name: "Add sound" }));
        await waitFor(() =>
            expect(client.sendStateEvent).toHaveBeenCalledWith(
                ROOM_ID,
                SOUND_EVENT_TYPE,
                { url: "mxc://example.org/x" },
                "mxcsound",
            ),
        );
    });

    it("shows why a sound couldn't be added", async () => {
        renderPanel();
        await userEvent.click(screen.getByRole("button", { name: "Add sound" }));
        await userEvent.type(screen.getByRole("textbox", { name: "Name" }), "bad name!");
        await userEvent.click(screen.getByRole("radio", { name: "From a link" }));
        await userEvent.type(screen.getByRole("textbox", { name: /Link/ }), "https://example.org/a.mp3");
        await userEvent.click(screen.getByRole("button", { name: "Add sound" }));
        expect(await screen.findByRole("alert")).toHaveTextContent(/lowercase letters/);
    });

    it("closes", async () => {
        renderPanel();
        await userEvent.click(screen.getByRole("button", { name: "Close" }));
        expect(onFinished).toHaveBeenCalled();
    });
});
