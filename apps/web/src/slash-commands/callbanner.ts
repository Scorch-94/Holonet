/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { _td } from "@element-hq/web-shared-components";

import { Command } from "./command";
import { CommandCategories } from "./interface";
import { isCurrentLocalRoom, reject, success } from "./utils";
import { UserFriendlyError } from "../languageHandler";
import { TimelineRenderingType } from "../contexts/RoomContext";
import { setCallBanner } from "../holonet/callBanner";

/** Holonet: /callbanner sets the GIF or image shown above the people in the room's call. */
export const callBannerCommand = new Command({
    command: "callbanner",
    args: "<image URL | clear>",
    description: _td("slash_command|holonet_callbanner|description"),
    isEnabled: (cli) => !isCurrentLocalRoom(cli),
    runFn: function (cli, roomId, _threadId, args) {
        if (!args?.trim()) {
            return reject(new UserFriendlyError("slash_command|holonet_callbanner|usage"));
        }
        return success(setCallBanner(cli, roomId, args));
    },
    category: CommandCategories.actions,
    renderingTypes: [TimelineRenderingType.Room],
});
