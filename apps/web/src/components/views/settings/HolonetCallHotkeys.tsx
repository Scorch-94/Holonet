/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useEffect, useRef, useState } from "react";
import { Button, IconButton, SettingsToggleInput, Text } from "@vector-im/compound-web";
import { CloseIcon } from "@vector-im/compound-design-tokens/assets/web/icons";

import { _t } from "../../../languageHandler";
import { useSettingValue } from "../../../hooks/useSettings";
import SettingsStore from "../../../settings/SettingsStore";
import { SettingLevel } from "../../../settings/SettingLevel";
import {
    type CallHotkey,
    type CallHotkeyId,
    hotkeyFromKey,
    hotkeyFromMouse,
    isModifier,
    isSameHotkey,
} from "../../../holonet/callHotkey";
import { pauseCallHotkeys, useCallHotkeysAvailable } from "../../../holonet/callHotkeys";
import { SettingsSection } from "./shared/SettingsSection";

const ACTIONS: CallHotkeyId[] = ["pushToTalk", "mute", "deafen"];

function actionName(id: CallHotkeyId): string {
    switch (id) {
        case "pushToTalk":
            return _t("holonet_call_hotkeys|push_to_talk");
        case "mute":
            return _t("holonet_call_hotkeys|mute");
        case "deafen":
            return _t("holonet_call_hotkeys|deafen");
    }
}

/**
 * Takes the next key, combination or mouse button as a hotkey, before anything else in the app sees it. Escape, a
 * left or right click, or leaving the window cancels.
 */
function useRecordHotkey(recording: boolean, onDone: (hotkey: CallHotkey | null) => void): void {
    const onDoneRef = useRef(onDone);
    useEffect(() => {
        onDoneRef.current = onDone;
    });
    useEffect(() => {
        if (!recording) return;
        const done = (hotkey: CallHotkey | null): void => onDoneRef.current(hotkey);
        pauseCallHotkeys(true);
        const swallow = (event: Event): void => {
            event.preventDefault();
            event.stopImmediatePropagation();
        };
        const onKeyDown = (event: KeyboardEvent): void => {
            swallow(event);
            if (event.key === "Escape") return done(null);
            // Ctrl, Alt or Shift may be the start of a combination: wait for the next key, or for it to be let go
            if (isModifier(event)) return;
            const hotkey = hotkeyFromKey(event);
            if (hotkey) done(hotkey);
        };
        const onKeyUp = (event: KeyboardEvent): void => {
            swallow(event);
            if (isModifier(event)) done(hotkeyFromKey(event));
        };
        const onMouseDown = (event: MouseEvent): void => {
            const hotkey = hotkeyFromMouse(event);
            if (hotkey) {
                swallow(event);
                // Letting go of a side button would go back or forward
                // (happens after the cleanup below, and `once` removes it)
                // oxlint-disable-next-line react-web-api/no-leaked-event-listener
                window.addEventListener("mouseup", swallow, { capture: true, once: true });
            }
            done(hotkey);
        };
        const onBlur = (): void => done(null);

        window.addEventListener("keydown", onKeyDown, true);
        window.addEventListener("keyup", onKeyUp, true);
        window.addEventListener("mousedown", onMouseDown, true);
        window.addEventListener("blur", onBlur);
        return () => {
            window.removeEventListener("keydown", onKeyDown, true);
            window.removeEventListener("keyup", onKeyUp, true);
            window.removeEventListener("mousedown", onMouseDown, true);
            window.removeEventListener("blur", onBlur);
            pauseCallHotkeys(false);
        };
    }, [recording]);
}

/** One hotkey: its name, a button showing the key that changes it, and a button to remove it. */
function HotkeyRow({ id, onError }: { id: CallHotkeyId; onError: (error: string | null) => void }): JSX.Element {
    const hotkeys = useSettingValue("Holonet.callHotkeys");
    const hotkey = hotkeys[id];
    const [recording, setRecording] = useState(false);
    const name = actionName(id);

    const save = (value: CallHotkey | undefined): void => {
        const next = { ...SettingsStore.getValue("Holonet.callHotkeys") };
        if (value) next[id] = value;
        else delete next[id];
        void SettingsStore.setValue("Holonet.callHotkeys", null, SettingLevel.DEVICE, next);
    };

    useRecordHotkey(recording, (picked) => {
        setRecording(false);
        if (!picked) return;
        const clash = ACTIONS.find((other) => other !== id && hotkeys[other] && isSameHotkey(hotkeys[other], picked));
        if (clash) {
            onError(_t("holonet_call_hotkeys|error_in_use", { key: picked.label, action: actionName(clash) }));
        } else {
            save(picked);
        }
    });

    const label = hotkey?.label ?? _t("holonet_call_hotkeys|not_set");
    return (
        <div className="mx_HolonetCallHotkeys_row">
            <Text as="span" size="md" className="mx_HolonetCallHotkeys_name">
                {name}
            </Text>
            <Button
                type="button"
                kind={recording ? "primary" : "secondary"}
                size="md"
                className="mx_HolonetCallHotkeys_key"
                aria-label={recording ? undefined : _t("holonet_call_hotkeys|set", { action: name, key: label })}
                onClick={() => {
                    onError(null);
                    setRecording(true);
                }}
            >
                {recording ? _t("holonet_call_hotkeys|recording") : label}
            </Button>
            <IconButton
                type="button"
                size="28px"
                disabled={!hotkey || recording}
                aria-label={_t("holonet_call_hotkeys|clear", { action: name })}
                onClick={() => {
                    onError(null);
                    save(undefined);
                }}
            >
                <CloseIcon />
            </IconButton>
        </div>
    );
}

/**
 * Holonet: Settings > Voice & video section to pick the push-to-talk, mute and deafen keys. They work while another
 * app is in front, which only the Windows desktop app can do; elsewhere it says so.
 */
export function HolonetCallHotkeys(): JSX.Element {
    const available = useCallHotkeysAvailable();
    const pushToTalk = useSettingValue("Holonet.pushToTalk");
    const hasPushToTalkKey = !!useSettingValue("Holonet.callHotkeys").pushToTalk;
    const [error, setError] = useState<string | null>(null);

    if (!available) {
        return (
            <SettingsSection heading={_t("holonet_call_hotkeys|heading")}>
                {_t("holonet_call_hotkeys|unavailable")}
            </SettingsSection>
        );
    }

    return (
        <SettingsSection heading={_t("holonet_call_hotkeys|heading")}>
            {_t("holonet_call_hotkeys|description")}
            <div>
                {ACTIONS.map((id) => (
                    <HotkeyRow key={id} id={id} onError={setError} />
                ))}
            </div>
            {error && (
                <div className="mx_HolonetCallHotkeys_error" role="alert">
                    {error}
                </div>
            )}
            <SettingsToggleInput
                name="holonet_push_to_talk"
                label={_t("holonet_call_hotkeys|push_to_talk_toggle")}
                helpMessage={
                    pushToTalk && !hasPushToTalkKey
                        ? _t("holonet_call_hotkeys|push_to_talk_needs_key")
                        : _t("holonet_call_hotkeys|push_to_talk_description")
                }
                checked={pushToTalk}
                onChange={(e) =>
                    void SettingsStore.setValue("Holonet.pushToTalk", null, SettingLevel.DEVICE, e.target.checked)
                }
            />
        </SettingsSection>
    );
}
