/*
 * Copyright 2026 Element Creations Ltd.
 *
 * SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
 * Please see LICENSE files in the repository root for full details.
 */

import React from "react";
import { fireEvent, render, screen, waitFor } from "@test-utils";
import userEvent from "@testing-library/user-event";
// Use real browser input for interactions that depend on CSS :hover or :focus-visible.
import { commands, userEvent as browserUser } from "vitest/browser";
import { composeStories } from "@storybook/react-vite";
import { describe, it, expect, vi } from "vitest";

import * as stories from "./RoomListItemView.stories";

const {
    Default,
    Selected,
    Bold,
    WithNotification,
    WithMention,
    WithVoiceCall,
    WithVideoCall,
    Invitation,
    UnsentMessage,
    NoMessagePreview,
    WithHoverMenu,
    WithStartCall,
    WithoutHoverMenu,
    WithDescription,
} = composeStories(stories);

describe("<RoomListItemView />", () => {
    it.each(["top", "bottom"] as const)("Holonet: marks where a dragged room will land (%s)", (dropPosition) => {
        const { container } = render(<Default dropPosition={dropPosition} />);
        const className = dropPosition === "top" ? /dropTargetTop/ : /dropTargetBottom/;
        expect(container.querySelector(".mx_RoomListItemView")?.className).toMatch(className);
    });

    it("renders Default story", () => {
        const { container } = render(<Default />);
        expect(container).toMatchSnapshot();
    });

    it("renders Selected story", () => {
        const { container } = render(<Selected />);
        expect(container).toMatchSnapshot();
    });

    it("renders Bold story", () => {
        const { container } = render(<Bold />);
        expect(container).toMatchSnapshot();
    });

    it("renders WithNotification story", () => {
        const { container } = render(<WithNotification />);
        expect(container).toMatchSnapshot();
    });

    it("renders WithMention story", () => {
        const { container } = render(<WithMention />);
        expect(container).toMatchSnapshot();
    });

    it("renders WithVoiceCall story", () => {
        const { container } = render(<WithVoiceCall />);
        expect(container).toMatchSnapshot();
    });

    it("renders WithVideoCall story", () => {
        const { container } = render(<WithVideoCall />);
        expect(container).toMatchSnapshot();
    });

    it("renders Invitation story", () => {
        const { container } = render(<Invitation />);
        expect(container).toMatchSnapshot();
    });

    it("renders UnsentMessage story", () => {
        const { container } = render(<UnsentMessage />);
        expect(container).toMatchSnapshot();
    });

    it("renders NoMessagePreview story", () => {
        const { container } = render(<NoMessagePreview />);
        expect(container).toMatchSnapshot();
    });

    it("renders WithHoverMenu story", () => {
        const { container } = render(<WithHoverMenu />);
        expect(container).toMatchSnapshot();
    });

    it("should call onOpenRoom when clicked", async () => {
        const user = userEvent.setup();
        render(<Default />);

        await user.click(screen.getByRole("option"));
        expect(Default.args.onOpenRoom).toHaveBeenCalled();
    });

    it("Holonet: joins the call, without opening the room, when the call icon is clicked", async () => {
        const user = userEvent.setup();
        vi.mocked(WithVideoCall.args.onOpenRoom!).mockClear();
        render(<WithVideoCall />);

        await user.click(screen.getByRole("button", { name: "Join call" }));
        expect(WithVideoCall.args.onJoinCall).toHaveBeenCalled();
        expect(WithVideoCall.args.onOpenRoom).not.toHaveBeenCalled();
    });

    it("Holonet: keeps the call icon last in the row, so it doesn't move when the hover menu shows", () => {
        render(<WithVideoCall />);

        const joinCall = screen.getByTestId("room-list-item-join-call");
        expect(joinCall.nextElementSibling).toBeNull();
    });

    it("Holonet: starts or joins a call when the room is double-clicked", async () => {
        const user = userEvent.setup();
        vi.mocked(Default.args.onStartCall!).mockClear();
        render(<Default />);

        await user.dblClick(screen.getByRole("option"));
        expect(Default.args.onStartCall).toHaveBeenCalledTimes(1);
    });

    it("Holonet: double-clicking the join call button doesn't also start a call", async () => {
        const user = userEvent.setup();
        vi.mocked(WithVideoCall.args.onStartCall!).mockClear();
        render(<WithVideoCall />);

        await user.dblClick(screen.getByRole("button", { name: "Join call" }));
        expect(WithVideoCall.args.onStartCall).not.toHaveBeenCalled();
    });

    it("Holonet: shows no join button when there is no call", () => {
        render(<Default />);
        expect(screen.queryByRole("button", { name: "Join call" })).not.toBeInTheDocument();
    });

    it("Holonet: shows what the room is for in a bar when the room is hovered", async () => {
        const user = userEvent.setup();
        render(<WithDescription />);

        await user.hover(screen.getByRole("option"));
        const description = "Plan game nights and share clips from last weekend's sessions.";
        expect(await screen.findByRole("tooltip")).toHaveTextContent(description);
        // Screen readers hear it too
        expect(screen.getByRole("option")).toHaveAccessibleDescription(description);
    });

    it("Holonet: doesn't show the full room name in a browser tooltip on hover", () => {
        render(<WithDescription />);
        expect(screen.getByTestId("room-name")).not.toHaveAttribute("title");
    });

    it("Holonet: shows no description bar when the room has no description", async () => {
        const user = userEvent.setup();
        render(<Default />);

        await user.hover(screen.getByRole("option"));
        await new Promise((resolve) => setTimeout(resolve, 500));
        expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    });

    it("Holonet: still opens the right-click menu with a description", async () => {
        const user = userEvent.setup();
        render(<WithDescription />);

        await user.pointer({ keys: "[MouseRight]", target: screen.getByRole("option") });
        expect(await screen.findByRole("menu")).toBeInTheDocument();
    });

    it("should have aria-selected true when selected", () => {
        render(<Selected />);
        expect(screen.getByRole("option")).toHaveAttribute("aria-selected", "true");
    });

    it("should have aria-selected false when not selected", () => {
        render(<Default />);
        expect(screen.getByRole("option")).toHaveAttribute("aria-selected", "false");
    });

    it("should have tabIndex -1 when not focused", () => {
        render(<Default />);
        expect(screen.getByRole("option")).toHaveAttribute("tabIndex", "-1");
    });

    it("should call onFocus when focused", () => {
        render(<Default />);
        screen.getByRole("option").focus();
        expect(Default.args.onFocus).toHaveBeenCalled();
    });

    it("should display notification decoration when present", () => {
        render(<WithNotification />);
        expect(screen.getByTestId("notification-decoration")).toBeInTheDocument();
    });

    it("should hide notification decoration when not present", () => {
        render(<Default />);
        expect(screen.queryByTestId("notification-decoration")).toBeNull();
    });

    const trigger = (name: string): HTMLElement | null => screen.queryByRole("button", { name });

    it("should show hover menu when showMoreOptionsMenu is true", async () => {
        render(<WithHoverMenu />);

        await browserUser.hover(screen.getByRole("option"));
        expect(trigger("More Options")).not.toBeNull();
    });

    it("should hide hover menu when showMoreOptionsMenu is false", async () => {
        render(<WithoutHoverMenu />);

        await browserUser.hover(screen.getByRole("option"));
        expect(trigger("More Options")).toBeNull();
    });

    it("should mount the hover menu only while the pointer is over the row", async () => {
        render(<WithHoverMenu />);
        const option = screen.getByRole("option");
        expect(trigger("More Options")).toBeNull();

        await browserUser.hover(option);
        expect(trigger("More Options")).not.toBeNull();

        await browserUser.unhover(option);
        await waitFor(() => expect(trigger("More Options")).toBeNull());
    });

    it.each(["More Options", "Notification options"])(
        "should keep the hover menu mounted while the %s menu is open",
        async (name) => {
            render(<WithHoverMenu showNotificationMenu={true} />);
            const option = screen.getByRole("option");

            await browserUser.hover(option);
            // Dispatched rather than clicked for real, which would leave the browser treating the
            // next programmatic focus as a mouse focus and defeat the keyboard test below.
            fireEvent.pointerDown(trigger(name)!, { button: 0, pointerType: "mouse" });
            await screen.findByRole("menu", { name });

            // The menu opens in a portal, so the pointer is over that rather than the row, and the
            // row must not unmount the trigger the menu hangs off.
            fireEvent.mouseLeave(option);

            // Searched among hidden nodes because the open menu is modal, which puts everything
            // outside it, the trigger included, behind an aria-hidden.
            expect(screen.queryByRole("button", { name, hidden: true })).not.toBeNull();
            expect(screen.getByRole("menu", { name })).toBeInTheDocument();
        },
    );

    it("reveals the hover menu on keyboard focus and clears it when focus leaves", async () => {
        // isFocused focuses the row via the keyboard on mount, so the hover menu is revealed.
        const { container } = render(<WithHoverMenu isFocused={true} />);
        const option = screen.getByRole("option");
        const moreButton = container.querySelector('[aria-label="More Options"]');

        expect(option.className).toMatch(/keyboardActive/);
        expect(moreButton).toBeVisible();

        // Focus leaving the row hides the menu again.
        option.blur();
        await waitFor(() => expect(option.className).not.toMatch(/keyboardActive/));
        expect(moreButton).not.toBeVisible();
    });

    it("restores focus to the notification trigger after clicking the row and tabbing to it", async () => {
        render(
            <>
                <WithHoverMenu showNotificationMenu={true} />
                <button type="button">Next control</button>
            </>,
        );

        await browserUser.click(screen.getByRole("option"));
        await browserUser.keyboard("{Tab}{Tab}");
        const notificationButton = screen.getByRole("button", { name: "Notification options" });
        expect(notificationButton).toHaveFocus();

        await browserUser.keyboard("{Enter}");
        await screen.findByRole("menu", { name: "Notification options" });
        await commands.parkPointer();
        await browserUser.keyboard("{ArrowDown}{Escape}");

        await waitFor(() => expect(notificationButton).toHaveFocus());
        expect(notificationButton).toBeVisible();

        await browserUser.keyboard("{Tab}");
        expect(screen.getByRole("button", { name: "Next control" })).toHaveFocus();
        await waitFor(() => expect(notificationButton).not.toBeInTheDocument());
    });

    // These use the real mouse, after the tests above that need the last input to be the keyboard
    describe("Holonet: start call phone", () => {
        it("shows a phone last in the row on hover that starts a call without opening the room", async () => {
            vi.mocked(WithStartCall.args.onStartCall!).mockClear();
            vi.mocked(WithStartCall.args.onOpenRoom!).mockClear();
            vi.mocked(WithStartCall.args.onShowHoverMenu!).mockClear();
            render(<WithStartCall />);
            expect(screen.queryByRole("button", { name: "Start call" })).not.toBeInTheDocument();

            await browserUser.hover(screen.getByRole("option"));
            const startCall = screen.getByRole("button", { name: "Start call" });
            expect(startCall).toBeVisible();
            expect(startCall.nextElementSibling).toBeNull();
            expect(WithStartCall.args.onShowHoverMenu).toHaveBeenCalledTimes(1);

            await browserUser.click(startCall);
            expect(WithStartCall.args.onStartCall).toHaveBeenCalledTimes(1);
            expect(WithStartCall.args.onOpenRoom).not.toHaveBeenCalled();
        });

        it("puts the start call phone in the same spot as the join call phone", async () => {
            const { unmount } = render(<WithVideoCall />);
            await browserUser.hover(screen.getByRole("option"));
            const joinCall = screen.getByTestId("room-list-item-join-call").getBoundingClientRect();
            unmount();

            render(<WithStartCall />);
            await browserUser.hover(screen.getByRole("option"));
            const startCall = screen.getByTestId("room-list-item-start-call").getBoundingClientRect();
            expect([startCall.x, startCall.y, startCall.width]).toEqual([joinCall.x, joinCall.y, joinCall.width]);
        });

        it.each([
            ["in_call", "You're already in a call"],
            ["no_permission", "You don't have permission to start calls here"],
        ] as const)("greys out the start call phone and says why (%s)", async (startCallState, reason) => {
            vi.mocked(WithStartCall.args.onStartCall!).mockClear();
            vi.mocked(WithStartCall.args.onOpenRoom!).mockClear();
            render(<WithStartCall startCallState={startCallState} />);

            await browserUser.hover(screen.getByRole("option"));
            const startCall = screen.getByRole("button", { name: reason });
            expect(startCall).toHaveAttribute("aria-disabled", "true");

            fireEvent.click(startCall);
            expect(WithStartCall.args.onStartCall).not.toHaveBeenCalled();
            expect(WithStartCall.args.onOpenRoom).not.toHaveBeenCalled();
        });

        it("marks the phone of a room with a call to pulse, but not the start call phone", async () => {
            const { unmount } = render(<WithVideoCall />);
            expect(screen.getByTestId("room-list-item-join-call").className).toMatch(/activeCallButton/);
            unmount();

            render(<WithStartCall />);
            await userEvent.hover(screen.getByRole("option"));
            expect(screen.getByTestId("room-list-item-start-call").className).not.toMatch(/activeCallButton/);
        });

        it("shows only the join call phone while the room has a call", async () => {
            render(<WithVideoCall startCallState="available" />);
            await userEvent.hover(screen.getByRole("option"));
            expect(screen.getByRole("button", { name: "Join call" })).toBeInTheDocument();
            expect(screen.queryByTestId("room-list-item-start-call")).not.toBeInTheDocument();
        });
    });
});
