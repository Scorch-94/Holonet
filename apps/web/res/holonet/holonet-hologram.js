/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

/*
 * Holonet hologram, loaded into the embedded Element Call page together with holonet-hologram.css.
 *
 * The CSS draws a small projector under every camera-off avatar and turns the avatar into a flickering hologram.
 * This script does the two things CSS can't do on its own:
 *  - adds the SVG filter that tints the avatar in the hologram colour, and
 *  - copies Holonet's theme style (body[data-holonet-theme] in the parent window, same origin) onto this page's
 *    <html> element, so the hologram follows the theme (cyan by default, purple for Kyber, red for Empire).
 */
(function () {
    "use strict";

    var FILTER_ID = "holonet-hologram-tint";
    var THEME_ATTRIBUTE = "data-holonet-theme";

    function addFilter() {
        if (document.getElementById(FILTER_ID)) return;
        var ns = "http://www.w3.org/2000/svg";
        var svg = document.createElementNS(ns, "svg");
        svg.setAttribute("aria-hidden", "true");
        svg.setAttribute("width", "0");
        svg.setAttribute("height", "0");
        svg.style.position = "absolute";
        // Brightness of the avatar, multiplied by the hologram colour from the CSS (--holonet-holo).
        svg.innerHTML =
            '<filter id="' +
            FILTER_ID +
            '" color-interpolation-filters="sRGB">' +
            '<feColorMatrix type="matrix" values="0.2126 0.7152 0.0722 0 0  0.2126 0.7152 0.0722 0 0  ' +
            '0.2126 0.7152 0.0722 0 0  0 0 0 1 0" result="luma"/>' +
            '<feFlood style="flood-color: var(--holonet-holo)" result="colour"/>' +
            '<feComposite in="luma" in2="colour" operator="arithmetic" k1="1.25" k2="0" k3="0.06" k4="0" result="tinted"/>' +
            '<feComposite in="tinted" in2="SourceGraphic" operator="in"/>' +
            "</filter>";
        document.body.appendChild(svg);
    }

    function copyTheme() {
        var theme = null;
        try {
            theme = window.parent !== window ? window.parent.document.body.getAttribute(THEME_ATTRIBUTE) : null;
        } catch (e) {
            // Not same-origin (shouldn't happen with the embedded Element Call): keep the default colour.
        }
        if (theme) document.documentElement.setAttribute(THEME_ATTRIBUTE, theme);
        else document.documentElement.removeAttribute(THEME_ATTRIBUTE);
    }

    function watchTheme() {
        copyTheme();
        try {
            if (window.parent === window) return;
            var observer = new window.parent.MutationObserver(copyTheme);
            observer.observe(window.parent.document.body, { attributes: true, attributeFilter: [THEME_ATTRIBUTE] });
            // The observer lives in the parent window, so stop it when the call page goes away.
            window.addEventListener("pagehide", function () {
                observer.disconnect();
            });
        } catch (e) {
            // As above: no parent to follow.
        }
    }

    function start() {
        addFilter();
        watchTheme();
    }

    if (document.body) start();
    else document.addEventListener("DOMContentLoaded", start);
})();
