/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, type SVGProps, useId } from "react";

import { CLEAR_HOLOGRAM_COLOUR, hologramColour, type HologramColourId } from "../../../../holonet/hologramColours";

/** The theme colours, shown as a gradient when you use the theme's colour. */
const THEME_STOPS = ["#3fd2ff", "#b46bff", "#ff4a4a"];

interface Props extends SVGProps<SVGSVGElement> {
    /** Your hologram colour; null for the theme's colour. */
    colour: HologramColourId | null;
}

/**
 * Holonet: the hologram colour button's icon, a small projector casting a beam up to a head-and-shoulders hologram.
 * The projector is drawn in the current text colour like the Compound icons; the beam and hologram show your colour.
 */
export function HolonetHologramIcon({ colour, ...props }: Props): JSX.Element {
    const id = useId();
    const gradientId = `${id}-theme`;
    const maskId = `${id}-scanlines`;
    const clear = colour === CLEAR_HOLOGRAM_COLOUR;
    const paint = clear ? "currentColor" : (hologramColour(colour)?.hex ?? `url(#${gradientId})`);
    return (
        <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 24 24"
            width="1em"
            height="1em"
            fill="currentColor"
            aria-hidden
            data-hologram-colour={colour ?? "theme"}
            {...props}
        >
            <defs>
                <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
                    {THEME_STOPS.map((stop, i) => (
                        <stop key={stop} offset={i / (THEME_STOPS.length - 1)} stopColor={stop} />
                    ))}
                </linearGradient>
                {/* A thin gap across the hologram, like a scanline */}
                <mask id={maskId}>
                    <rect width="24" height="24" fill="#fff" />
                    <path d="M6 11h12" stroke="#000" strokeWidth=".6" />
                </mask>
            </defs>
            {/* Beam: a soft fan of light from the lens, with brighter edges */}
            <path d="M10.4 16.4 4.2 2.6h15.6l-6.2 13.8z" fill={paint} fillOpacity={clear ? 0.12 : 0.25} />
            <path
                d="M10.4 16.4 4.2 2.6M13.6 16.4l6.2-13.8"
                stroke={paint}
                strokeWidth="1.1"
                strokeLinecap="round"
                fill="none"
            />
            {/* Hologram: a head and shoulders, see-through glass when clear */}
            <g
                mask={`url(#${maskId})`}
                fill={clear ? "#fff" : paint}
                stroke={clear ? "currentColor" : "none"}
                strokeWidth=".9"
            >
                <circle cx="12" cy="6.6" r="2.2" />
                <path d="M8.9 12.6a3.1 3.3 0 0 1 6.2 0z" />
            </g>
            {/* Light rising from the lens to the hologram */}
            <path d="M12 13.8v1.1" stroke={paint} strokeWidth="1" strokeLinecap="round" />
            {/* Projector: lens, body and base */}
            <rect x="10" y="16" width="4" height="1.4" rx=".5" />
            <rect x="7" y="17.8" width="10" height="2" rx=".7" />
            <rect x="4" y="20.2" width="16" height="2" rx=".7" />
        </svg>
    );
}
