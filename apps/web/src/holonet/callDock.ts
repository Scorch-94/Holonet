/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { EventEmitter } from "events";
import { useEffect, useState } from "react";

/** Emitted whenever the dock slot or whether a call wants docking changes. */
export const CALL_DOCK_UPDATE = "update";

/**
 * Keeps track of where Holonet docks the call window.
 *
 * Upstream Element shows an ongoing call that is not on screen in a floating picture-in-picture window. Holonet
 * docks it at the top of the right sidebar instead. The sidebar registers its dock slot here, and the PiP container
 * renders the call into that slot when there is one.
 */
export class CallDock extends EventEmitter {
    private slotElement: HTMLElement | null = null;
    private callWaiting = false;

    /** The element the call window is rendered into, if a sidebar is showing one. */
    public get slot(): HTMLElement | null {
        return this.slotElement;
    }

    /** Whether there is a call that should be shown in the dock right now. */
    public get hasCall(): boolean {
        return this.callWaiting;
    }

    /**
     * Registers (or, with null, removes) the dock slot. Only the slot that is currently registered can remove
     * itself, so a sidebar unmounting after a new one mounted does not clear the new slot.
     */
    public setSlot(element: HTMLElement | null, previous?: HTMLElement | null): void {
        if (element === null && previous && previous !== this.slotElement) return;
        if (element === this.slotElement) return;
        this.slotElement = element;
        this.emit(CALL_DOCK_UPDATE);
    }

    public setHasCall(hasCall: boolean): void {
        if (hasCall === this.callWaiting) return;
        this.callWaiting = hasCall;
        this.emit(CALL_DOCK_UPDATE);
    }
}

/** The app's one call dock. */
export const callDock = new CallDock();

/** Re-renders when the dock changes and returns whether a call is waiting to be docked. */
export function useCallDockHasCall(dock: CallDock = callDock): boolean {
    const [hasCall, setHasCall] = useState(dock.hasCall);
    useEffect(() => {
        const update = (): void => setHasCall(dock.hasCall);
        dock.on(CALL_DOCK_UPDATE, update);
        update();
        return () => {
            dock.off(CALL_DOCK_UPDATE, update);
        };
    }, [dock]);
    return hasCall;
}
