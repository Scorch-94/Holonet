/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE in the repository root for full details.
*/

// @vitest-environment happy-dom

import { describe, expect, it } from "vitest";

import { Behaviours } from "./behaviours";
import { CollapseOnCallResizeBehaviour } from "./CollapseOnCallResizeBehaviour";
import { CollapseOnWindowResizeBehaviour } from "./CollapseOnWindowResizeBehaviour";

describe("Behaviours", () => {
    it("does not collapse the room list when a call starts", () => {
        expect(Behaviours).not.toContain(CollapseOnCallResizeBehaviour);
    });

    it("still collapses the room list on a narrow window", () => {
        expect(Behaviours).toContain(CollapseOnWindowResizeBehaviour);
    });
});
