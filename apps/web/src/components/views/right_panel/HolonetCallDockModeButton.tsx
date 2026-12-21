/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX } from "react";
import { IconButton } from "@vector-im/compound-web";
import CollapseIcon from "@vector-im/compound-design-tokens/assets/web/icons/collapse";
import ExpandIcon from "@vector-im/compound-design-tokens/assets/web/icons/expand";

import { _t } from "../../../languageHandler";
import { callDock as defaultCallDock, type CallDock, useCallDockMode } from "../../../holonet/callDock";

interface Props {
    /** The dock whose view to switch. Defaults to the app's call dock; tests pass their own. */
    dock?: CallDock;
}

/**
 * Button in the corner of a docked call that switches between the compact view (spotlight and controls) and the
 * expanded view (everyone's tiles and all the controls).
 */
export function HolonetCallDockModeButton({ dock = defaultCallDock }: Props): JSX.Element {
    const mode = useCallDockMode(dock);
    const label =
        mode === "compact" ? _t("holonet_call_dock|switch_to_expanded") : _t("holonet_call_dock|switch_to_compact");

    return (
        <IconButton
            className="mx_HolonetCallDock_modeButton"
            size="28px"
            kind="secondary"
            tooltip={label}
            aria-label={label}
            data-testid="holonet-call-dock-mode"
            onClick={dock.toggleMode}
        >
            {mode === "compact" ? <ExpandIcon /> : <CollapseIcon />}
        </IconButton>
    );
}
