/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { EventEmitter } from "events";
import { useEffect, useRef, useState } from "react";
import { logger } from "matrix-js-sdk/src/logger";

/** Emitted whenever the dock slot, whether a call wants docking, or the dock's view changes. */
export const CALL_DOCK_UPDATE = "update";

/**
 * How a docked call is shown in the sidebar.
 *  - compact: a short window with only the spotlight (the shared screen or whoever is talking) and the call controls.
 *    The room info panel is left out, so the space under the call stays empty.
 *  - expanded: the call fills the sidebar, with everyone's tiles and all of Element Call's controls.
 */
export type CallDockMode = "compact" | "expanded";

/** localStorage key that remembers the chosen {@link CallDockMode} on this device. */
export const CALL_DOCK_MODE_KEY = "holonet_call_dock_mode";

/** How often to check that the docked Element Call page is showing the right view, while a call is docked. */
export const CALL_DOCK_SYNC_MS = 1000;

const CALL_FRAME_SELECTOR = 'iframe[src*="/widgets/element-call/"]';

/** The part of Element Call's `window.controls` that switches its picture-in-picture view. */
interface ElementCallControls {
    canEnterPip(): boolean;
    enablePip(): void;
    disablePip(): void;
}

function readMode(storage: Storage | undefined): CallDockMode {
    try {
        return storage?.getItem(CALL_DOCK_MODE_KEY) === "compact" ? "compact" : "expanded";
    } catch {
        return "expanded";
    }
}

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
    private dockMode: CallDockMode;
    private syncTimer: ReturnType<typeof setInterval> | null = null;
    /** The picture-in-picture state we last put each Element Call page in, so it is only switched when needed. */
    private pipApplied = new WeakMap<Document, boolean>();

    /**
     * @param storage - Where the chosen view is remembered; localStorage unless a test passes its own.
     * @param doc - The document the call frames are in; the real one unless a test passes its own.
     */
    public constructor(
        private readonly storage: Storage | undefined = globalThis.localStorage,
        private readonly doc: Document | undefined = globalThis.document,
    ) {
        super();
        this.dockMode = readMode(storage);
    }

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
        this.changed();
    }

    public setHasCall(hasCall: boolean): void {
        if (hasCall === this.callWaiting) return;
        this.callWaiting = hasCall;
        this.changed();
    }

    /** Whether a docked call is shown compact or expanded. Remembered on this device. */
    public get mode(): CallDockMode {
        return this.dockMode;
    }

    public setMode(mode: CallDockMode): void {
        if (mode === this.dockMode) return;
        this.dockMode = mode;
        try {
            this.storage?.setItem(CALL_DOCK_MODE_KEY, mode);
        } catch (e) {
            logger.debug("Couldn't remember the call dock view", e);
        }
        this.changed();
    }

    /** Switches between the compact and the expanded view. */
    public toggleMode = (): void => {
        this.setMode(this.dockMode === "compact" ? "expanded" : "compact");
    };

    /** Whether a call is showing in a sidebar dock right now (rather than in the room or floating). */
    public get isDocked(): boolean {
        return this.callWaiting && this.slotElement !== null;
    }

    private changed(): void {
        this.syncCallFrames();
        // Element Call only accepts the picture-in-picture switch once its call is running, and the call page can
        // load after the call is docked, so keep checking while a call is docked.
        if (this.isDocked && !this.syncTimer) {
            this.syncTimer = setInterval(() => this.syncCallFrames(), CALL_DOCK_SYNC_MS);
        } else if (!this.isDocked && this.syncTimer) {
            clearInterval(this.syncTimer);
            this.syncTimer = null;
        }
        this.emit(CALL_DOCK_UPDATE);
    }

    /**
     * Puts each Element Call page in its picture-in-picture view (spotlight and controls only) while the call is
     * docked compact, and back in its normal view otherwise. The expanded dock is tall enough for Element Call's
     * own layout with everyone's tiles.
     */
    public syncCallFrames(): void {
        if (!this.doc) return;
        const pip = this.isDocked && this.dockMode === "compact";
        for (const frame of this.doc.querySelectorAll<HTMLIFrameElement>(CALL_FRAME_SELECTOR)) {
            try {
                const win = frame.contentWindow as (Window & { controls?: ElementCallControls }) | null;
                if (!win?.controls) continue;
                // Keyed by document, so a call page that reloads starts again. Pages we never switched are already
                // in their normal view.
                const page = win.document;
                if ((this.pipApplied.get(page) ?? false) === pip) continue;
                if (!win.controls.canEnterPip()) continue; // No call running in it yet
                if (pip) win.controls.enablePip();
                else win.controls.disablePip();
                this.pipApplied.set(page, pip);
            } catch (e) {
                logger.debug("Couldn't switch the call's view", e);
            }
        }
    }
}

/** The app's one call dock. */
export const callDock = new CallDock();

/** Re-renders when the dock changes and returns the value `read` takes from it. */
function useCallDockValue<T>(dock: CallDock, read: (dock: CallDock) => T): T {
    const [value, setValue] = useState(() => read(dock));
    const reader = useRef(read);
    reader.current = read;
    useEffect(() => {
        const update = (): void => setValue(reader.current(dock));
        dock.on(CALL_DOCK_UPDATE, update);
        update();
        return () => {
            dock.off(CALL_DOCK_UPDATE, update);
        };
    }, [dock]);
    return value;
}

/** Re-renders when the dock changes and returns whether a call is waiting to be docked. */
export function useCallDockHasCall(dock: CallDock = callDock): boolean {
    return useCallDockValue(dock, (d) => d.hasCall);
}

/** Re-renders when the dock changes and returns whether a call is showing in a sidebar dock. */
export function useCallDockIsDocked(dock: CallDock = callDock): boolean {
    return useCallDockValue(dock, (d) => d.isDocked);
}

/** Re-renders when the dock changes and returns whether the docked call is shown compact or expanded. */
export function useCallDockMode(dock: CallDock = callDock): CallDockMode {
    return useCallDockValue(dock, (d) => d.mode);
}
