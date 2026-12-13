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
import { setVoiceRoom } from "../holocord/voiceRooms";

/** Holocord: /voiceroom on|off makes the room a voice room, or an ordinary room again. */
export const voiceRoomCommand = new Command({
    command: "voiceroom",
    args: "<on | off>",
    description: _td("slash_command|holocord_voiceroom|description"),
    isEnabled: (cli) => !isCurrentLocalRoom(cli),
    runFn: function (cli, roomId, _threadId, args) {
        if (!args?.trim()) {
            return reject(new UserFriendlyError("slash_command|holocord_voiceroom|usage"));
        }
        return success(setVoiceRoom(cli, roomId, args));
    },
    category: CommandCategories.admin,
    renderingTypes: [TimelineRenderingType.Room],
});
