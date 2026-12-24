/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type ChangeEvent, type JSX, type SyntheticEvent, useEffect, useRef, useState } from "react";
import { EmojiPicker, limitUserStatusInputText } from "@element-hq/web-shared-components";
import { Menu } from "@vector-im/compound-web";
import { type MatrixClient } from "matrix-js-sdk/src/matrix";
import { logger } from "matrix-js-sdk/src/logger";

import { _t } from "../../../languageHandler";
import * as recent from "../../../emojipicker/recent";
import { clearOwnCustomStatus, getOwnCustomStatus } from "../../../holonet/customStatus";
import { setUserStatus } from "../../../utils/userStatus";
import DialogButtons from "../elements/DialogButtons";
import Field from "../elements/Field";
import BaseDialog from "./BaseDialog";

/** The emoji a new status starts with. */
const DEFAULT_EMOJI = "💬";

/** Props for {@link HolonetCustomStatusDialog}. */
interface Props {
    /** The Matrix client. */
    client: MatrixClient;
    /** Called when the window closes. */
    onFinished: () => void;
}

/**
 * Holonet: the window for writing a custom status, a short message and an emoji that everyone sees next to your name.
 * It opens from your name in the status bar and starts with the status you have now, if any.
 */
export function HolonetCustomStatusDialog({ client, onFinished }: Props): JSX.Element {
    const [emoji, setEmoji] = useState(DEFAULT_EMOJI);
    const [text, setText] = useState("");
    const [hasStatus, setHasStatus] = useState(false);
    const [pickerOpen, setPickerOpen] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(false);
    // Whether you changed anything yet, so a slow answer from the server doesn't replace what you typed
    const edited = useRef(false);

    useEffect(() => {
        let cancelled = false;
        getOwnCustomStatus(client)
            .then((status) => {
                if (cancelled || !status) return;
                setHasStatus(true);
                if (edited.current) return;
                setEmoji(status.emoji);
                setText(status.text);
            })
            .catch((e) => logger.warn("Failed to load custom status", e));
        return () => {
            cancelled = true;
        };
    }, [client]);

    const trimmed = text.trim();

    const run = async (action: () => Promise<void>): Promise<void> => {
        if (busy) return;
        setBusy(true);
        setError(false);
        try {
            await action();
            onFinished();
        } catch (e) {
            logger.error("Failed to save custom status", e);
            setError(true);
            setBusy(false);
        }
    };

    const save = (ev?: SyntheticEvent): void => {
        ev?.preventDefault();
        if (trimmed) void run(() => setUserStatus(client, { emoji, text: trimmed }));
    };

    const chooseEmoji = (unicode: string): boolean => {
        edited.current = true;
        setEmoji(unicode);
        setPickerOpen(false);
        return true;
    };

    return (
        <BaseDialog
            className="mx_HolonetCustomStatusDialog"
            title={_t("holonet_custom_status|title")}
            onFinished={onFinished}
            fixedWidth={false}
        >
            <form onSubmit={save}>
                <p>{_t("holonet_custom_status|description")}</p>
                <div className="mx_HolonetCustomStatusDialog_fields">
                    <Menu
                        open={pickerOpen}
                        onOpenChange={setPickerOpen}
                        title={_t("holonet_custom_status|choose_emoji")}
                        showTitle={false}
                        align="start"
                        className="mx_HolonetCustomStatusDialog_picker"
                        trigger={
                            <button
                                type="button"
                                className="mx_HolonetCustomStatusDialog_emoji"
                                aria-label={_t("holonet_custom_status|choose_emoji")}
                            >
                                {emoji}
                            </button>
                        }
                    >
                        <EmojiPicker
                            onChoose={chooseEmoji}
                            onFinished={() => setPickerOpen(false)}
                            recentEmojis={recent.get()}
                            onRecordRecent={recent.add}
                            showQuickReactions={false}
                        />
                    </Menu>
                    <Field
                        type="text"
                        label={_t("holonet_custom_status|text_label")}
                        placeholder={_t("holonet_custom_status|text_placeholder")}
                        value={text}
                        onChange={(ev: ChangeEvent<HTMLInputElement>) => {
                            edited.current = true;
                            setText(limitUserStatusInputText(ev.target.value));
                        }}
                        autoComplete="off"
                        autoFocus
                    />
                </div>
                {error && (
                    <p className="mx_HolonetCustomStatusDialog_error" role="alert">
                        {_t("holonet_custom_status|error")}
                    </p>
                )}
                <DialogButtons
                    primaryButton={_t("action|save")}
                    primaryIsSubmit
                    primaryDisabled={!trimmed || busy}
                    onPrimaryButtonClick={save}
                    hasCancel={hasStatus}
                    cancelButton={_t("holonet_custom_status|clear")}
                    onCancel={() => void run(() => clearOwnCustomStatus(client))}
                    disabled={busy}
                />
            </form>
        </BaseDialog>
    );
}
