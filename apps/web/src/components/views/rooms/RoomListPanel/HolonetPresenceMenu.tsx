/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useEffect, useState } from "react";
import { type MatrixClient } from "matrix-js-sdk/src/matrix";
import { logger } from "matrix-js-sdk/src/logger";

import { _t } from "../../../../languageHandler";
import { ReactionIcon, UserProfileIcon } from "@vector-im/compound-design-tokens/assets/web/icons";

import IconizedContextMenu, {
    IconizedContextMenuOption,
    IconizedContextMenuOptionList,
    IconizedContextMenuRadio,
} from "../../context_menus/IconizedContextMenu";
import { alwaysAboveRightOf, ChevronFace } from "../../../structures/ContextMenu";
import { PresenceBadge } from "../../avatars/PresenceBadge";
import { type PresenceChoice, setPresenceChoice, supportsBusyPresence } from "../../../../holonet/presenceChoice";
import dis from "../../../../dispatcher/dispatcher";
import { Action } from "../../../../dispatcher/actions";
import { UserTab } from "../../dialogs/UserTab";
import { HolonetCustomStatusDialog } from "../../dialogs/HolonetCustomStatusDialog";
import { useFeatureEnabled } from "../../../../hooks/useSettings";
import Modal from "../../../../Modal";

/**
 * The status bar's label for a status you can pick.
 * @param choice - The status.
 */
export function presenceChoiceLabel(choice: PresenceChoice): string {
    switch (choice) {
        case "online":
            return _t("holonet_status_bar|online");
        case "unavailable":
            return _t("holonet_status_bar|away");
        case "busy":
            return _t("holonet_status_bar|busy");
        case "offline":
            return _t("holonet_status_bar|invisible");
    }
}

interface Props {
    /** The Matrix client. */
    client: MatrixClient;
    /** The status you picked last. */
    current: PresenceChoice;
    /** The element the menu opens above. */
    anchor: HTMLElement;
    /** Called when the menu closes. */
    onFinished: () => void;
}

/**
 * Holonet: the menu that opens from your name in the status bar, to pick Online, Away, Do not disturb
 * (when the homeserver supports it) or Invisible, to write a custom status (when the homeserver sends profile changes to
 * other people), or to open your profile settings (name, picture, shape, rotating pictures, hologram colour).
 */
export function HolonetPresenceMenu({ client, current, anchor, onFinished }: Props): JSX.Element {
    const [busySupported, setBusySupported] = useState(current === "busy");
    useEffect(() => {
        let cancelled = false;
        void supportsBusyPresence(client).then((supported) => {
            if (!cancelled && supported) setBusySupported(true);
        });
        return () => {
            cancelled = true;
        };
    }, [client]);

    const choices: PresenceChoice[] = ["online", "unavailable", ...(busySupported ? ["busy" as const] : []), "offline"];

    const pick = (choice: PresenceChoice): void => {
        onFinished();
        setPresenceChoice(client, choice).catch((e) => logger.error("Failed to set presence", e));
    };

    // Off when the homeserver doesn't support it: see the setting's controller
    const customStatusEnabled = useFeatureEnabled("feature_user_status");
    const editCustomStatus = (): void => {
        onFinished();
        Modal.createDialog(HolonetCustomStatusDialog, { client });
    };

    const editProfile = (): void => {
        onFinished();
        dis.dispatch({ action: Action.ViewUserSettings, initialTabId: UserTab.Account });
    };

    return (
        <IconizedContextMenu
            {...alwaysAboveRightOf(anchor.getBoundingClientRect(), ChevronFace.None, 8)}
            onFinished={onFinished}
            className="mx_HolonetPresenceMenu"
            compact
        >
            <IconizedContextMenuOptionList first label={_t("holonet_status_bar|set_status")}>
                {choices.map((choice) => (
                    <IconizedContextMenuRadio
                        key={choice}
                        label={presenceChoiceLabel(choice)}
                        icon={<PresenceBadge state={choice} size={12} className="mx_HolonetPresenceMenu_badge" />}
                        active={choice === current}
                        onClick={() => pick(choice)}
                    />
                ))}
            </IconizedContextMenuOptionList>
            <IconizedContextMenuOptionList>
                {customStatusEnabled && (
                    <IconizedContextMenuOption
                        label={_t("holonet_status_bar|custom_status")}
                        icon={<ReactionIcon className="mx_HolonetPresenceMenu_icon" />}
                        onClick={editCustomStatus}
                    />
                )}
                <IconizedContextMenuOption
                    label={_t("holonet_status_bar|edit_profile")}
                    icon={<UserProfileIcon className="mx_HolonetPresenceMenu_icon" />}
                    onClick={editProfile}
                />
            </IconizedContextMenuOptionList>
        </IconizedContextMenu>
    );
}
