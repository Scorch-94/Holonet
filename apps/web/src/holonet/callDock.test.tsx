/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import React from "react";
import { act, fireEvent, render, renderHook, screen } from "test-utils-rtl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
    CALL_DOCK_MODE_KEY,
    CALL_DOCK_SYNC_MS,
    CALL_DOCK_UPDATE,
    CallDock,
    useCallDockHasCall,
    useCallDockIsDocked,
    useCallDockMode,
} from "./callDock";
import { HolonetCallDockSlot } from "../components/views/right_panel/HolonetCallDockSlot";
import { HolonetCallDockModeButton } from "../components/views/right_panel/HolonetCallDockModeButton";
import { HolonetCallDockCard } from "../components/views/right_panel/HolonetCallDockCard";
import { RightPanelPhases } from "../stores/right-panel/RightPanelStorePhases";

/** A fresh in-memory storage, so tests don't share the remembered view. */
function memoryStorage(initial: Record<string, string> = {}): Storage {
    const data = new Map(Object.entries(initial));
    return {
        get length() {
            return data.size;
        },
        clear: () => data.clear(),
        getItem: (key) => data.get(key) ?? null,
        key: (index) => [...data.keys()][index] ?? null,
        removeItem: (key) => void data.delete(key),
        setItem: (key, value) => void data.set(key, value),
    };
}

/** Adds a fake Element Call frame to the document, with spies for its picture-in-picture controls. */
function addCallFrame(running = true): {
    frame: HTMLIFrameElement;
    controls: {
        canEnterPip: ReturnType<typeof vi.fn>;
        enablePip: ReturnType<typeof vi.fn>;
        disablePip: ReturnType<typeof vi.fn>;
    };
    setRunning: (value: boolean) => void;
} {
    let isRunning = running;
    const controls = {
        canEnterPip: vi.fn(() => isRunning),
        enablePip: vi.fn(),
        disablePip: vi.fn(),
    };
    const frame = document.createElement("iframe");
    frame.src = "https://holonet.example/widgets/element-call/index.html#?roomId=!room:example";
    const page = {};
    Object.defineProperty(frame, "contentWindow", { value: { controls, document: page } });
    document.body.appendChild(frame);
    return { frame, controls, setRunning: (value) => (isRunning = value) };
}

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
        const dock = new CallDock(memoryStorage());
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

describe("CallDock view (compact or expanded)", () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
        document.body.innerHTML = "";
    });

    it("starts expanded and remembers the chosen view", () => {
        const storage = memoryStorage();
        const dock = new CallDock(storage);
        const listener = vi.fn();
        dock.on(CALL_DOCK_UPDATE, listener);
        expect(dock.mode).toBe("expanded");

        dock.toggleMode();
        expect(dock.mode).toBe("compact");
        expect(storage.getItem(CALL_DOCK_MODE_KEY)).toBe("compact");
        dock.setMode("compact");
        expect(listener).toHaveBeenCalledTimes(1);

        expect(new CallDock(storage).mode).toBe("compact");
        expect(new CallDock(memoryStorage({ [CALL_DOCK_MODE_KEY]: "nonsense" })).mode).toBe("expanded");
    });

    it("still switches when the view can't be remembered", () => {
        const storage = memoryStorage();
        storage.setItem = () => {
            throw new Error("full");
        };
        const dock = new CallDock(storage);
        dock.setMode("compact");
        expect(dock.mode).toBe("compact");
    });

    it("counts a call as docked only while there is a slot for it", () => {
        const dock = new CallDock(memoryStorage());
        const { result } = renderHook(() => useCallDockIsDocked(dock));
        act(() => dock.setHasCall(true));
        expect(result.current).toBe(false);

        act(() => dock.setSlot(document.createElement("div")));
        expect(result.current).toBe(true);
        act(() => dock.setHasCall(false));
        expect(result.current).toBe(false);
    });

    it("puts Element Call in its picture-in-picture view while docked compact", () => {
        const { controls } = addCallFrame();
        const dock = new CallDock(memoryStorage({ [CALL_DOCK_MODE_KEY]: "compact" }), document);

        dock.setHasCall(true);
        expect(controls.enablePip).not.toHaveBeenCalled(); // Not docked yet: no slot
        const slot = document.createElement("div");
        dock.setSlot(slot);
        expect(controls.enablePip).toHaveBeenCalledTimes(1);

        // Checking again later does not switch it again.
        vi.advanceTimersByTime(CALL_DOCK_SYNC_MS * 3);
        expect(controls.enablePip).toHaveBeenCalledTimes(1);

        dock.setMode("expanded");
        expect(controls.disablePip).toHaveBeenCalledTimes(1);
        dock.setMode("compact");
        expect(controls.enablePip).toHaveBeenCalledTimes(2);

        // Leaving the dock (such as opening the call in the room) puts the normal view back.
        dock.setHasCall(false);
        expect(controls.disablePip).toHaveBeenCalledTimes(2);
    });

    it("waits for the call to be running before switching its view", () => {
        const { controls, setRunning } = addCallFrame(false);
        const dock = new CallDock(memoryStorage({ [CALL_DOCK_MODE_KEY]: "compact" }), document);
        dock.setSlot(document.createElement("div"));
        dock.setHasCall(true);
        expect(controls.enablePip).not.toHaveBeenCalled();

        setRunning(true);
        vi.advanceTimersByTime(CALL_DOCK_SYNC_MS);
        expect(controls.enablePip).toHaveBeenCalledTimes(1);

        // No more checks once the call leaves the dock.
        dock.setHasCall(false);
        controls.disablePip.mockClear();
        dock.setMode("expanded");
        dock.setMode("compact");
        vi.advanceTimersByTime(CALL_DOCK_SYNC_MS * 3);
        expect(controls.enablePip).toHaveBeenCalledTimes(1);
    });

    it("leaves expanded calls and frames without controls alone", () => {
        const { controls } = addCallFrame();
        const bare = document.createElement("iframe");
        bare.src = "https://holonet.example/widgets/element-call/index.html";
        document.body.appendChild(bare);
        const dock = new CallDock(memoryStorage(), document);
        dock.setSlot(document.createElement("div"));
        dock.setHasCall(true);
        vi.advanceTimersByTime(CALL_DOCK_SYNC_MS);

        expect(controls.enablePip).not.toHaveBeenCalled();
        expect(controls.disablePip).not.toHaveBeenCalled();
        dock.setHasCall(false);
    });

    it("keeps going when a call page throws", () => {
        const { controls } = addCallFrame();
        controls.enablePip.mockImplementation(() => {
            throw new Error("No call is running");
        });
        const dock = new CallDock(memoryStorage({ [CALL_DOCK_MODE_KEY]: "compact" }), document);
        dock.setSlot(document.createElement("div"));
        expect(() => dock.setHasCall(true)).not.toThrow();
        dock.setHasCall(false);
    });

    it("re-renders hook users when the view changes", () => {
        const dock = new CallDock(memoryStorage());
        const { result } = renderHook(() => useCallDockMode(dock));
        expect(result.current).toBe("expanded");
        act(() => dock.toggleMode());
        expect(result.current).toBe("compact");
    });

    it("marks the dock slot with the view", () => {
        const dock = new CallDock(memoryStorage());
        render(<HolonetCallDockSlot dock={dock} />);
        expect(screen.getByTestId("holonet-call-dock")).toHaveAttribute("data-mode", "expanded");
        act(() => dock.toggleMode());
        expect(screen.getByTestId("holonet-call-dock")).toHaveAttribute("data-mode", "compact");
    });
});

describe("HolonetCallDockModeButton", () => {
    it("switches between the compact and expanded view", () => {
        const dock = new CallDock(memoryStorage());
        render(<HolonetCallDockModeButton dock={dock} />);

        fireEvent.click(screen.getByRole("button", { name: "Switch to compact call view" }));
        expect(dock.mode).toBe("compact");
        fireEvent.click(screen.getByRole("button", { name: "Switch to expanded call view" }));
        expect(dock.mode).toBe("expanded");
    });
});

describe("HolonetCallDockCard", () => {
    function dockedCall(mode: "compact" | "expanded"): CallDock {
        const dock = new CallDock(memoryStorage({ [CALL_DOCK_MODE_KEY]: mode }));
        dock.setSlot(document.createElement("div"));
        dock.setHasCall(true);
        return dock;
    }

    function card(dock: CallDock, phase: RightPanelPhases): React.ReactElement {
        return (
            <HolonetCallDockCard phase={phase} dock={dock}>
                <div>card</div>
            </HolonetCallDockCard>
        );
    }

    it("shows the card when no call is docked", () => {
        const dock = new CallDock(memoryStorage());
        render(card(dock, RightPanelPhases.RoomSummary));
        expect(screen.getByText("card")).toBeInTheDocument();
    });

    it("leaves out room info under a compact call, but shows other cards", () => {
        const dock = dockedCall("compact");
        const { rerender } = render(card(dock, RightPanelPhases.RoomSummary));
        expect(screen.queryByText("card")).toBeNull();

        rerender(card(dock, RightPanelPhases.ThreadPanel));
        expect(screen.getByText("card")).toBeInTheDocument();
        dock.setHasCall(false);
    });

    it("hides the card under an expanded call, until another card is opened", () => {
        const dock = dockedCall("expanded");
        const { rerender } = render(card(dock, RightPanelPhases.RoomSummary));
        expect(screen.queryByText("card")).toBeNull();

        rerender(card(dock, RightPanelPhases.MemberList));
        expect(dock.mode).toBe("compact");
        expect(screen.getByText("card")).toBeInTheDocument();
        dock.setHasCall(false);
    });
});
