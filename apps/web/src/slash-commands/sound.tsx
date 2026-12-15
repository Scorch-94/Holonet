/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React from "react";
import { _td } from "@element-hq/web-shared-components";

import { Command } from "./command";
import { CommandCategories } from "./interface";
import { isCurrentLocalRoom, reject, splitAtFirstSpace, success } from "./utils";
import { _t, UserFriendlyError } from "../languageHandler";
import { TimelineRenderingType } from "../contexts/RoomContext";
import Modal from "../Modal";
import InfoDialog from "../components/views/dialogs/InfoDialog";
import { addSound, listSounds, playSound, removeSound } from "../holonet/sounds";

/**
 * Holonet: /sound plays a sound from the room's soundboard into its call.
 *   /sound <name>              play a sound (you must be in the room's call)
 *   /sound list                show the room's sounds
 *   /sound add <name> <link>   add or replace a sound (moderators, by default)
 *   /sound add <name> <youtube link> [start] [seconds]   clip a sound from a YouTube video
 *   /sound remove <name>       remove a sound
 */
export const soundCommand = new Command({
    command: "sound",
    args: "<name> | list | add <name> <link> [start] [seconds] | remove <name>",
    description: _td("slash_command|holonet_sound|description"),
    isEnabled: (cli) => !isCurrentLocalRoom(cli),
    runFn: function (cli, roomId, _threadId, args) {
        const room = cli.getRoom(roomId);
        if (!room) return reject(new UserFriendlyError("slash_command|could_not_find_room"));

        const [action, rest] = splitAtFirstSpace(args?.trim() ?? "");
        switch (action.toLowerCase()) {
            case "":
            case "list": {
                const sounds = listSounds(room);
                Modal.createDialog(InfoDialog, {
                    title: _t("slash_command|holonet_sound|list_title"),
                    description: (
                        <p>{sounds.length ? sounds.join(", ") : _t("slash_command|holonet_sound|list_empty")}</p>
                    ),
                    hasCloseButton: true,
                });
                return success();
            }
            case "add": {
                const [name, ...more] = (rest ?? "").trim().split(/\s+/);
                const [link, start, seconds, ...extra] = more;
                if (/^(https?|mxc):\/\//i.test(name ?? "") && !link) {
                    return reject(new UserFriendlyError("slash_command|holonet_sound|missing_name"));
                }
                if (!name || !link || extra.length) {
                    return reject(new UserFriendlyError("slash_command|holonet_sound|usage"));
                }
                return success(addSound(cli, roomId, name, link, start, seconds));
            }
            case "remove":
                if (!rest) return reject(new UserFriendlyError("slash_command|holonet_sound|usage"));
                return success(removeSound(cli, roomId, rest));
            default:
                return success(playSound(cli, room, action));
        }
    },
    category: CommandCategories.actions,
    renderingTypes: [TimelineRenderingType.Room],
});
