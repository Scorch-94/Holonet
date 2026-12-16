/*
Copyright 2024 New Vector Ltd.
Copyright 2019-2022 The Matrix.org Foundation C.I.C.
Copyright 2016 OpenMarket Ltd

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { type ResolveDefaults, type WebConfigJson } from "shared-types";

import { type ValidatedServerConfig } from "./utils/ValidatedServerConfig";
import { type DEFAULTS } from "./SdkConfig.ts";

/**
 * Bug reports are enabled but must only be locally
 * downloadable.
 */
export const BugReportEndpointURLLocal = "local";

export interface ConfigOptions extends WebConfigJson {
    /**
     * This is not a real config field, we're just abusing the config structure to pass around a validated server config
     */
    validated_server_config?: ValidatedServerConfig;

    /**
     * Holonet: a Help section created in every member's room list on first start. Members can
     * collapse it, move rooms out of it or delete it, and those choices are kept.
     */
    holonet_help_section?: {
        /** Name of the section. Defaults to "Help". */
        name?: string;
        /** Room ids (`!id:server`) or aliases (`#alias:server`) of the rooms to put in the section. */
        rooms: string[];
    };

    /**
     * Holonet: alias (or id) of the world-readable room where the achievements bot keeps everyone's
     * progress, e.g. `#achievements:trevors.cloud`. Achievements are hidden when unset.
     */
    holonet_achievements_room?: string;

    /**
     * Holonet: address of the sound clipper service (holonet/server/sound-clipper), which lets `/sound add`
     * take YouTube links. Without it, YouTube links are refused with an explanation.
     */
    holonet_sound_clipper_url?: string;

    /**
     * Holonet: one-step sign-in. Hides the homeserver box and the "Sign in with" dropdown, so the
     * sign-in page only asks for "Email or username" and a password. Anything with an `@` in the middle
     * is sent as an email address, everything else as a username on the default homeserver.
     */
    holonet_simple_login?: boolean;

    /**
     * Holonet: where new members make an account. When set, "Create account" on the sign-in page
     * opens this page instead of the homeserver's own registration.
     */
    holonet_signup_url?: string;

    /**
     * Holonet: alias of the shared soundboard room, such as "#soundboard:trevors.cloud". Defaults to #soundboard on
     * the user's homeserver.
     */
    holonet_soundboard_room?: string;

    /**
     * Holonet: KLIPY app key (from partner.klipy.com) for the GIF picker in the message composer. The GIF button is
     * hidden when unset.
     */
    holonet_gif_api_key?: string;
}

/**
 * Type representing the effective config.json structure after DEFAULTS has been merged in
 */
export type IConfigOptions = ResolveDefaults<ConfigOptions, typeof DEFAULTS>;
