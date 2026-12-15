/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React from "react";
import { type Room } from "matrix-js-sdk/src/matrix";
import { _td } from "@element-hq/web-shared-components";

import { Command } from "./command";
import { CommandCategories } from "./interface";
import { isCurrentLocalRoom, reject, splitAtFirstSpace, success } from "./utils";
import { _t, UserFriendlyError } from "../languageHandler";
import { TimelineRenderingType } from "../contexts/RoomContext";
import Modal from "../Modal";
import InfoDialog from "../components/views/dialogs/InfoDialog";
import { addSound, listSounds, playSound, removeSound } from "../holonet/sounds";
import { joinSoundboardRoom } from "../holonet/soundboardRoom";

/**
 * Holonet: /sound plays a sound from the shared soundboard into this room's call.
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
        const [action, rest] = splitAtFirstSpace(args?.trim() ?? "");
        // The sounds live in the shared soundboard room; they play into this room's call
        const soundboard = async (): Promise<Room> => {
            const room = await joinSoundboardRoom(cli);
            if (!room) throw new UserFriendlyError("slash_command|holonet_sound|no_soundboard");
            return room;
        };
        switch (action.toLowerCase()) {
            case "":
            case "list":
                return success(
                    soundboard().then((room) => {
                        const sounds = listSounds(room);
                        Modal.createDialog(InfoDialog, {
                            title: _t("slash_command|holonet_sound|list_title"),
                            description: (
                                <p>
                                    {sounds.length ? sounds.join(", ") : _t("slash_command|holonet_sound|list_empty")}
                                </p>
                            ),
                            hasCloseButton: true,
                        });
                    }),
                );
            case "add": {
                const [name, ...more] = (rest ?? "").trim().split(/\s+/);
                const [link, start, seconds, ...extra] = more;
                if (/^(https?|mxc):\/\//i.test(name ?? "") && !link) {
                    return reject(new UserFriendlyError("slash_command|holonet_sound|missing_name"));
                }
                if (!name || !link || extra.length) {
                    return reject(new UserFriendlyError("slash_command|holonet_sound|usage"));
                }
                return success(soundboard().then((room) => addSound(cli, room.roomId, name, link, start, seconds)));
            }
            case "remove":
                if (!rest) return reject(new UserFriendlyError("slash_command|holonet_sound|usage"));
                return success(soundboard().then((room) => removeSound(cli, room.roomId, rest)));
            default:
                return success(soundboard().then((room) => playSound(cli, room, action, roomId)));
        }
    },
    category: CommandCategories.actions,
    renderingTypes: [TimelineRenderingType.Room],
});
