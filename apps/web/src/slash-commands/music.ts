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
import { addMusic } from "../holonet/watchTogetherBridge";

/** Holonet: /music <YouTube link> adds a song to the music queue of this room's call. */
export const musicCommand = new Command({
    command: "music",
    args: "<YouTube link>",
    description: _td("slash_command|holonet_music|description"),
    isEnabled: (cli) => !isCurrentLocalRoom(cli),
    runFn: function (_cli, roomId, _threadId, args) {
        const link = args?.trim();
        if (!link) return reject(new UserFriendlyError("slash_command|holonet_music|usage"));
        return success(addMusic(roomId, link));
    },
    category: CommandCategories.actions,
    renderingTypes: [TimelineRenderingType.Room],
});
