/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useCallback, useRef } from "react";

import { callDock as defaultCallDock, type CallDock, useCallDockMode } from "../../../holonet/callDock";

interface Props {
    /** The dock to register with. Defaults to the app's call dock; tests pass their own. */
    dock?: CallDock;
}

/**
 * The spot at the top of the right sidebar where Holonet docks an ongoing call that is not shown in the main view.
 * The PiP container renders the call into this element; it collapses to nothing while it is empty. Its `data-mode`
 * says whether the call is shown compact or expanded.
 */
export function HolonetCallDockSlot({ dock = defaultCallDock }: Props): JSX.Element {
    const mode = useCallDockMode(dock);
    const current = useRef<HTMLDivElement | null>(null);
    const setRef = useCallback(
        (element: HTMLDivElement | null): void => {
            const previous = current.current;
            current.current = element;
            dock.setSlot(element, previous);
        },
        [dock],
    );

    return <div className="mx_HolonetCallDock" data-testid="holonet-call-dock" data-mode={mode} ref={setRef} />;
}
