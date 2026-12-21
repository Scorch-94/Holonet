/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, type ReactNode, useEffect, useRef } from "react";

import {
    callDock as defaultCallDock,
    type CallDock,
    useCallDockIsDocked,
    useCallDockMode,
} from "../../../holonet/callDock";
import { RightPanelPhases } from "../../../stores/right-panel/RightPanelStorePhases";

interface Props {
    /** The right panel's current card. */
    phase: RightPanelPhases | null | undefined;
    /** The card itself. */
    children: ReactNode;
    /** The call dock. Defaults to the app's call dock; tests pass their own. */
    dock?: CallDock;
}

/**
 * Wraps the right panel's card to make room for a docked call.
 *  - Expanded: the call fills the sidebar, so the card is hidden. Opening another card (such as threads or people)
 *    switches the call to compact so the card can show.
 *  - Compact: the room info card is left out, leaving empty space under the call. Other cards show under the call.
 */
export function HolonetCallDockCard({ phase, children, dock = defaultCallDock }: Props): JSX.Element | null {
    const docked = useCallDockIsDocked(dock);
    const mode = useCallDockMode(dock);

    const lastPhase = useRef(phase);
    useEffect(() => {
        if (phase === lastPhase.current) return;
        lastPhase.current = phase;
        if (dock.isDocked && dock.mode === "expanded" && phase !== RightPanelPhases.RoomSummary) {
            dock.setMode("compact");
        }
    }, [phase, dock]);

    if (docked && (mode === "expanded" || phase === RightPanelPhases.RoomSummary)) return null;
    return <>{children}</>;
}
