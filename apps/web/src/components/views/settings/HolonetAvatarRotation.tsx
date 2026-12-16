/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type ChangeEvent, type JSX, useCallback, useRef, useState } from "react";
import { logger } from "matrix-js-sdk/src/logger";
import {
    ErrorMessage,
    Field,
    Heading,
    InlineField,
    Label,
    RadioInput,
    Root,
    SettingsToggleInput,
    Text,
} from "@vector-im/compound-web";
import PlusIcon from "@vector-im/compound-design-tokens/assets/web/icons/plus";
import CloseIcon from "@vector-im/compound-design-tokens/assets/web/icons/close";

import { _t } from "../../../languageHandler";
import { useMatrixClientContext } from "../../../contexts/MatrixClientContext";
import { useAccountData } from "../../../hooks/useAccountData";
import { mediaFromMxc } from "../../../customisations/Media";
import { chromeFileInputFix } from "../../../utils/BrowserWorkarounds";
import AccessibleButton from "../elements/AccessibleButton";
import {
    AVATAR_ROTATION_EVENT_TYPE,
    type AvatarRotationContent,
    MAX_ROTATION_PICTURES,
    ROTATION_INTERVALS,
    type RotationInterval,
    addRotationPictures,
    readRotation,
    removeRotationPicture,
    setRotationEnabled,
    setRotationInterval,
} from "../../../holonet/avatarRotation";
// Holonet: each rotating picture can be framed on its own
import { framingFor, framingStyle, isFramed, useAvatarStyle } from "../../../holonet/avatarStyle";
import { openAvatarFramingDialog } from "../dialogs/HolonetAvatarFramingDialog";
import { OwnProfileStore } from "../../../stores/OwnProfileStore";

const intervalLabel = (minutes: RotationInterval): string =>
    minutes === 60
        ? _t("holonet_avatar_rotation|every_hour")
        : _t("holonet_avatar_rotation|every_minutes", { minutes });

/**
 * Holonet: lets you pick up to 20 profile pictures and swap between them every 15, 30 or 60 minutes.
 * Shown under your profile picture in Settings > Account.
 */
export function HolonetAvatarRotation(): JSX.Element {
    const client = useMatrixClientContext();
    const rotation = readRotation(useAccountData<AvatarRotationContent>(client, AVATAR_ROTATION_EVENT_TYPE));
    const style = useAvatarStyle(client, client.getSafeUserId());
    const fileInputRef = useRef<HTMLInputElement>(null);
    const [uploading, setUploading] = useState(false);
    const [error, setError] = useState(false);

    const slotsLeft = MAX_ROTATION_PICTURES - rotation.pictures.length;

    const onFilesChosen = useCallback(
        async (e: ChangeEvent<HTMLInputElement>): Promise<void> => {
            const files = [...(e.target.files ?? [])].filter((f) => f.type.startsWith("image/")).slice(0, slotsLeft);
            e.target.value = "";
            if (!files.length) return;
            setUploading(true);
            setError(false);
            try {
                const mxcs: string[] = [];
                for (const file of files) {
                    const { content_uri: uri } = await client.uploadContent(file);
                    mxcs.push(uri);
                }
                await addRotationPictures(client, mxcs);
            } catch (err) {
                logger.warn("Holonet: couldn't add rotating profile pictures", err);
                setError(true);
            } finally {
                setUploading(false);
            }
        },
        [client, slotsLeft],
    );

    const onToggle = useCallback(
        (e: ChangeEvent<HTMLInputElement>): void => void setRotationEnabled(client, e.target.checked),
        [client],
    );

    return (
        <div className="mx_HolonetAvatarRotation">
            <Heading as="h3" size="sm" weight="semibold">
                {_t("holonet_avatar_rotation|title")}
            </Heading>
            <Text size="sm" className="mx_HolonetAvatarRotation_description">
                {_t("holonet_avatar_rotation|description", { max: MAX_ROTATION_PICTURES })}
            </Text>

            <ul className="mx_HolonetAvatarRotation_grid" aria-label={_t("holonet_avatar_rotation|pictures_label")}>
                {rotation.pictures.map((mxc, i) => (
                    <li
                        key={mxc}
                        className="mx_HolonetAvatarRotation_picture"
                        data-current={rotation.enabled && i === rotation.index}
                    >
                        <AccessibleButton
                            className="mx_HolonetAvatarRotation_frame"
                            title={_t("holonet_avatar_rotation|frame_n", { n: i + 1 })}
                            data-holonet-shape={style.shape}
                            data-holonet-framed={isFramed(framingFor(style, mxc)) || undefined}
                            style={framingStyle(framingFor(style, mxc))}
                            onClick={() =>
                                void openAvatarFramingDialog(client, mxc, [
                                    OwnProfileStore.instance.avatarMxc,
                                    ...rotation.pictures,
                                ])
                            }
                        >
                            <img
                                src={mediaFromMxc(mxc).getSquareThumbnailHttp(64) ?? undefined}
                                alt={_t("holonet_avatar_rotation|picture_n", { n: i + 1 })}
                            />
                        </AccessibleButton>
                        <AccessibleButton
                            className="mx_HolonetAvatarRotation_remove"
                            title={_t("holonet_avatar_rotation|remove_n", { n: i + 1 })}
                            onClick={() => void removeRotationPicture(client, mxc)}
                        >
                            <CloseIcon width="14px" height="14px" />
                        </AccessibleButton>
                    </li>
                ))}
                {slotsLeft > 0 && (
                    <li>
                        <AccessibleButton
                            className="mx_HolonetAvatarRotation_add"
                            title={_t("holonet_avatar_rotation|add")}
                            disabled={uploading}
                            onClick={() => fileInputRef.current?.click()}
                        >
                            <PlusIcon width="24px" height="24px" />
                        </AccessibleButton>
                    </li>
                )}
            </ul>
            <input
                type="file"
                multiple
                accept="image/*"
                style={{ display: "none" }}
                ref={fileInputRef}
                onClick={chromeFileInputFix}
                onChange={(e) => void onFilesChosen(e)}
                data-testid="holonet-avatar-rotation-input"
            />
            <Text size="sm" className="mx_HolonetAvatarRotation_count">
                {uploading
                    ? _t("holonet_avatar_rotation|uploading")
                    : _t("holonet_avatar_rotation|count", {
                          count: rotation.pictures.length,
                          max: MAX_ROTATION_PICTURES,
                      })}
            </Text>
            {error && <ErrorMessage>{_t("holonet_avatar_rotation|upload_error")}</ErrorMessage>}

            <Root className="mx_HolonetAvatarRotation_form" onSubmit={(e) => e.preventDefault()}>
                <SettingsToggleInput
                    name="holonet_avatar_rotation_enabled"
                    label={_t("holonet_avatar_rotation|enable")}
                    helpMessage={
                        rotation.pictures.length < 2
                            ? _t("holonet_avatar_rotation|need_two")
                            : _t("holonet_avatar_rotation|app_open_note")
                    }
                    checked={rotation.enabled}
                    disabled={rotation.pictures.length < 2}
                    onChange={onToggle}
                />
                <Field
                    name="holonet_avatar_rotation_interval"
                    role="radiogroup"
                    aria-label={_t("holonet_avatar_rotation|interval_label")}
                >
                    <Label>{_t("holonet_avatar_rotation|interval_label")}</Label>
                    {ROTATION_INTERVALS.map((minutes) => (
                        <InlineField
                            key={minutes}
                            name={`holonet_avatar_rotation_interval_${minutes}`}
                            control={
                                <RadioInput
                                    id={`holonet_avatar_rotation_interval_${minutes}`}
                                    checked={rotation.intervalMinutes === minutes}
                                    onChange={() => void setRotationInterval(client, minutes)}
                                />
                            }
                        >
                            <Label htmlFor={`holonet_avatar_rotation_interval_${minutes}`}>
                                {intervalLabel(minutes)}
                            </Label>
                        </InlineField>
                    ))}
                </Field>
            </Root>
        </div>
    );
}
