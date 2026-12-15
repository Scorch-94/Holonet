/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, type SVGProps, useId } from "react";

/**
 * Holonet: the soundboard button's icon, a mixing desk with a speaker, faders and pads cut out of it.
 * Drawn in the current text colour like the Compound icons.
 */
export function HolonetSoundboardIcon(props: SVGProps<SVGSVGElement>): JSX.Element {
    const maskId = useId();
    return (
        <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 24 24"
            width="1em"
            height="1em"
            fill="currentColor"
            aria-hidden
            {...props}
        >
            <mask id={maskId}>
                <rect width="24" height="24" fill="#fff" />
                {/* Speaker with two sound waves */}
                <path d="M5 5.5h1.6L8.6 4v5L6.6 7.5H5z" fill="#000" />
                <path
                    d="M10 5.2a2 2 0 0 1 0 2.6M11.4 4.1a3.6 3.6 0 0 1 0 4.8"
                    stroke="#000"
                    strokeWidth="1"
                    strokeLinecap="round"
                    fill="none"
                />
                {/* Small pads */}
                <rect x="14.5" y="4.2" width="2.2" height="2.2" rx=".5" fill="#000" />
                <rect x="17.8" y="4.2" width="2.2" height="2.2" rx=".5" fill="#000" />
                {/* Faders */}
                <rect x="5.3" y="11" width="1" height="8" rx=".5" fill="#000" />
                <rect x="8.3" y="11" width="1" height="8" rx=".5" fill="#000" />
                <rect x="11.3" y="11" width="1" height="8" rx=".5" fill="#000" />
                <rect x="4.6" y="12.6" width="2.4" height="1.6" rx=".4" fill="#000" />
                <rect x="7.6" y="15.6" width="2.4" height="1.6" rx=".4" fill="#000" />
                <rect x="10.6" y="13.4" width="2.4" height="1.6" rx=".4" fill="#000" />
                {/* Buttons */}
                <circle cx="15.6" cy="12" r="1.2" fill="#000" />
                <circle cx="18.9" cy="12" r="1.2" fill="#000" />
                <circle cx="15.6" cy="15.3" r="1.2" fill="#000" />
                <circle cx="18.9" cy="15.3" r="1.2" fill="#000" />
                <circle cx="15.6" cy="18.6" r="1.2" fill="#000" />
                <circle cx="18.9" cy="18.6" r="1.2" fill="#000" />
            </mask>
            <rect x="2.5" y="2" width="19" height="20" rx="3" mask={`url(#${maskId})`} />
        </svg>
    );
}
