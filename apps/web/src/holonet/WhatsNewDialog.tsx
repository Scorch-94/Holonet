/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, type ReactNode } from "react";

import { _t } from "../languageHandler";
import SdkConfig from "../SdkConfig";
import BaseDialog from "../components/views/dialogs/BaseDialog";
import type { WhatsNew } from "./whatsNew";

/** Props for {@link WhatsNewDialog}. */
interface WhatsNewDialogProps {
    /** The notes to show. */
    whatsNew: WhatsNew;
    /** Called when the dialog is closed with the X button or Escape. */
    onFinished: () => void;
}

/** Renders the little markdown the changelog uses inside a line: `code`, **bold** and [links](...) as plain text. */
function renderInline(text: string): ReactNode[] {
    const parts = text.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").split(/(`[^`]+`|\*\*[^*]+\*\*)/);
    return parts.map((part, i) => {
        if (part.startsWith("`") && part.endsWith("`") && part.length > 1)
            return <code key={i}>{part.slice(1, -1)}</code>;
        if (part.startsWith("**") && part.endsWith("**") && part.length > 3)
            return <strong key={i}>{part.slice(2, -2)}</strong>;
        return part;
    });
}

/**
 * Holonet: a centred window listing what changed in this version, shown once after an update.
 * Closed with the X in the top-right corner (or Escape).
 */
export function WhatsNewDialog({ whatsNew, onFinished }: WhatsNewDialogProps): JSX.Element {
    const brand = SdkConfig.get().brand;
    const title = whatsNew.version
        ? _t("holonet_whats_new|title_version", { brand, version: whatsNew.version })
        : _t("holonet_whats_new|title", { brand });

    return (
        <BaseDialog
            className="hn_WhatsNewDialog"
            title={title}
            hasCancel={true}
            onFinished={onFinished}
            contentId="hn_WhatsNewDialog_content"
        >
            <div className="hn_WhatsNewDialog_content" id="hn_WhatsNewDialog_content">
                {whatsNew.groups.map((group, g) => (
                    <section key={g} className="hn_WhatsNewDialog_group">
                        {group.title && <h3 className="hn_WhatsNewDialog_groupTitle">{group.title}</h3>}
                        <ul>
                            {group.items.map((item, i) => (
                                <li key={i}>
                                    {renderInline(item.text)}
                                    {item.children.length > 0 && (
                                        <ul>
                                            {item.children.map((child, c) => (
                                                <li key={c}>{renderInline(child)}</li>
                                            ))}
                                        </ul>
                                    )}
                                </li>
                            ))}
                        </ul>
                    </section>
                ))}
            </div>
        </BaseDialog>
    );
}
