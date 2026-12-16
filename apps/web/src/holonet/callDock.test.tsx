/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import React from "react";
import { act, render, renderHook } from "test-utils-rtl";
import { describe, expect, it, vi } from "vitest";

import { CALL_DOCK_UPDATE, CallDock, useCallDockHasCall } from "./callDock";
import { HolonetCallDockSlot } from "../components/views/right_panel/HolonetCallDockSlot";

describe("CallDock", () => {
    it("tracks the slot and tells listeners when it changes", () => {
        const dock = new CallDock();
        const listener = vi.fn();
        dock.on(CALL_DOCK_UPDATE, listener);
        const element = document.createElement("div");

        dock.setSlot(element);
        expect(dock.slot).toBe(element);
        dock.setSlot(element);
        expect(listener).toHaveBeenCalledTimes(1);

        dock.setSlot(null, element);
        expect(dock.slot).toBeNull();
        expect(listener).toHaveBeenCalledTimes(2);
    });

    it("does not let an old slot clear a newer one", () => {
        const dock = new CallDock();
        const oldSlot = document.createElement("div");
        const newSlot = document.createElement("div");

        dock.setSlot(oldSlot);
        dock.setSlot(newSlot);
        dock.setSlot(null, oldSlot);

        expect(dock.slot).toBe(newSlot);
    });

    it("only emits when whether a call is waiting changes", () => {
        const dock = new CallDock();
        const listener = vi.fn();
        dock.on(CALL_DOCK_UPDATE, listener);

        dock.setHasCall(false);
        expect(listener).not.toHaveBeenCalled();
        dock.setHasCall(true);
        dock.setHasCall(true);
        expect(dock.hasCall).toBe(true);
        expect(listener).toHaveBeenCalledTimes(1);
    });

    it("re-renders hook users when a call comes and goes", () => {
        const dock = new CallDock();
        const { result } = renderHook(() => useCallDockHasCall(dock));
        expect(result.current).toBe(false);

        act(() => dock.setHasCall(true));
        expect(result.current).toBe(true);

        act(() => dock.setHasCall(false));
        expect(result.current).toBe(false);
    });
});

describe("HolonetCallDockSlot", () => {
    it("registers itself as the dock slot while mounted", () => {
        const dock = new CallDock();
        const { getByTestId, unmount } = render(<HolonetCallDockSlot dock={dock} />);

        expect(dock.slot).toBe(getByTestId("holonet-call-dock"));

        unmount();
        expect(dock.slot).toBeNull();
    });

    it("hands over to a newer slot without clearing it", () => {
        const dock = new CallDock();
        const first = render(<HolonetCallDockSlot dock={dock} />);
        const second = render(<HolonetCallDockSlot dock={dock} />);
        const secondSlot = dock.slot;

        first.unmount();
        expect(dock.slot).toBe(secondSlot);
        second.unmount();
        expect(dock.slot).toBeNull();
    });
});
