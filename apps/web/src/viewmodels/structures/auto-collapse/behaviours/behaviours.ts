/*
 * Copyright 2026 Element Creations Ltd.
 *
 * SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
 * Please see LICENSE files in the repository root for full details.
 */

import type { CallStore } from "../../../../stores/CallStore";
import type { CollapseHandler } from "../CollapseHandler";
import type { BaseCollapseBehaviour } from "./BaseCollapseBehaviour";
import { CollapseOnWindowResizeBehaviour } from "./CollapseOnWindowResizeBehaviour";

/**
 * The auto-collapse behaviours used by the app.
 * Holonet: CollapseOnCallResizeBehaviour is left out so the room list stays open when a call starts. The type keeps
 * the (collapseHandler, callStore) constructor that AutoCollapse calls every behaviour with.
 */
export const Behaviours: Array<{
    new (collapseHandler: CollapseHandler, callStore: CallStore): BaseCollapseBehaviour;
    shouldStartCollapsed(): boolean;
}> = [CollapseOnWindowResizeBehaviour];
