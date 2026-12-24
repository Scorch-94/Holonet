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
import { startWatching } from "../holonet/watchTogetherBridge";

/** Holonet: /watch <YouTube link> plays a video for everyone in this room's call. */
export const watchCommand = new Command({
    command: "watch",
    args: "<YouTube link>",
    description: _td("slash_command|holonet_watch|description"),
    isEnabled: (cli) => !isCurrentLocalRoom(cli),
    runFn: function (_cli, roomId, _threadId, args) {
        const link = args?.trim();
        if (!link) return reject(new UserFriendlyError("slash_command|holonet_watch|usage"));
        return success(startWatching(roomId, link));
    },
    category: CommandCategories.actions,
    renderingTypes: [TimelineRenderingType.Room],
});
