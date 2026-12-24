/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

/*
 * Holonet hologram, loaded into the embedded Element Call page together with holonet-hologram.css.
 *
 * The CSS draws a small projector under every camera-off avatar and turns the avatar into a flickering hologram.
 * This script does the things CSS can't do on its own:
 *  - adds the SVG filter that tints the avatar in the hologram colour,
 *  - copies Holonet's theme style (body[data-holonet-theme] in the parent window, same origin) onto this page's
 *    <html> element, so the hologram follows the theme (cyan by default, purple for Kyber, red for Empire,
 *    brass for Titanic, gold for Spellbook, lantern amber for Sanctum), and
 *  - gives each person's hologram the colour they picked. It asks Holonet (window.parent.holonetHologramColours,
 *    see src/holonet/hologramColours.ts) for the colour of everyone whose avatar is showing, again every 20 seconds
 *    and whenever Holonet calls window.holonetHologram.refresh(). Holonet answers with { hex: "#rrggbb", tint }, where
 *    tint is false for the "clear" colour: the picture keeps its own colours and only the beam and glow use hex.
 *  - draws each person's avatar in the shape and framing they picked for their profile picture (circle, square,
 *    diamond, hexagon). It asks Holonet (window.parent.holonetAvatarStyles, see src/holonet/avatarStyle.ts) at the
 *    same times as for colours, and Holonet answers with the CSS for the avatar and for its picture.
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

    var HEX = /^#[0-9a-f]{6}$/i;
    var AVATAR_SELECTOR = '[data-testid="videoTile"] > div:first-child > [data-type][aria-label]';
    var REFRESH_MS = 20000;
    var colourStyle = null;
    var refreshing = false;
    var refreshAgain = false;

    /** A tint filter for one picked colour, like the theme one but with the colour fixed. */
    function addColourFilter(hex) {
        var id = FILTER_ID + "-" + hex.slice(1).toLowerCase();
        if (document.getElementById(id)) return id;
        var ns = "http://www.w3.org/2000/svg";
        var svg = document.createElementNS(ns, "svg");
        svg.setAttribute("aria-hidden", "true");
        svg.setAttribute("width", "0");
        svg.setAttribute("height", "0");
        svg.style.position = "absolute";
        svg.innerHTML =
            '<filter id="' +
            id +
            '" color-interpolation-filters="sRGB">' +
            '<feColorMatrix type="matrix" values="0.2126 0.7152 0.0722 0 0  0.2126 0.7152 0.0722 0 0  ' +
            '0.2126 0.7152 0.0722 0 0  0 0 0 1 0" result="luma"/>' +
            '<feFlood flood-color="' +
            hex +
            '" result="colour"/>' +
            '<feComposite in="luma" in2="colour" operator="arithmetic" k1="1.25" k2="0" k3="0.06" k4="0" result="tinted"/>' +
            '<feComposite in="tinted" in2="SourceGraphic" operator="in"/>' +
            "</filter>";
        document.body.appendChild(svg);
        return id;
    }

    /** The CSS rule giving one person's tile their colour. */
    function colourRule(userId, hex, tint) {
        var r = parseInt(hex.slice(1, 3), 16);
        var g = parseInt(hex.slice(3, 5), 16);
        var b = parseInt(hex.slice(5, 7), 16);
        var label = window.CSS && CSS.escape ? CSS.escape(userId) : userId.replace(/["\\]/g, "\\$&");
        return (
            '[data-testid="videoTile"]:has(> div:first-child > [data-type][aria-label="' +
            label +
            '"]) {--holonet-holo: ' +
            hex +
            "; --holonet-holo-glow: rgb(" +
            r +
            " " +
            g +
            " " +
            b +
            " / 45%); --holonet-holo-beam: " +
            r +
            " " +
            g +
            " " +
            b +
            "; " +
            (tint
                ? '--holonet-holo-tint: url("#' + addColourFilter(hex) + '");}'
                : "--holonet-holo-tint: brightness(1); --holonet-holo-boost: brightness(1);}")
        );
    }

    /** Look up the colour of everyone whose avatar is showing and colour their tiles. */
    function refreshColours() {
        if (refreshing) {
            refreshAgain = true;
            return;
        }
        var bridge;
        try {
            bridge = window.parent !== window ? window.parent.holonetHologramColours : null;
        } catch (e) {
            bridge = null;
        }
        if (!bridge) return;
        var userIds = [];
        document.querySelectorAll(AVATAR_SELECTOR).forEach(function (avatar) {
            var userId = avatar.getAttribute("aria-label");
            if (userId && userId.charAt(0) === "@" && userIds.indexOf(userId) === -1) userIds.push(userId);
        });
        refreshing = true;
        Promise.all(
            userIds.map(function (userId) {
                return Promise.resolve(bridge.colourFor(userId)).then(
                    function (colour) {
                        return colour && typeof colour.hex === "string" && HEX.test(colour.hex)
                            ? colourRule(userId, colour.hex, colour.tint !== false)
                            : "";
                    },
                    function () {
                        return "";
                    },
                );
            }),
        ).then(function (rules) {
            if (!colourStyle) {
                colourStyle = document.createElement("style");
                document.head.appendChild(colourStyle);
            }
            var css = rules.join("\n");
            if (colourStyle.textContent !== css) colourStyle.textContent = css;
            refreshing = false;
            if (refreshAgain) {
                refreshAgain = false;
                refreshColours();
            }
        });
    }

    var shapeStyle = null;
    var shaping = false;
    var shapeAgain = false;

    /** The quoted CSS string for a user ID. */
    function cssString(value) {
        return '"' + value.replace(/["\\]/g, "\\$&").replace(/[\u0000-\u001f\u007f]/g, "") + '"';
    }

    /** Only CSS declarations, so an answer can't close the rule and start another. */
    function declarations(css) {
        return typeof css === "string" && !/[{}<]/.test(css) ? css : "";
    }

    /** Look up the shape and framing of everyone whose avatar is showing and draw their avatars that way. */
    function refreshShapes() {
        if (shaping) {
            shapeAgain = true;
            return;
        }
        var bridge;
        try {
            bridge = window.parent !== window ? window.parent.holonetAvatarStyles : null;
        } catch (e) {
            bridge = null;
        }
        if (!bridge) return;
        var userIds = [];
        document.querySelectorAll('[data-type][aria-label^="@"]').forEach(function (avatar) {
            var userId = avatar.getAttribute("aria-label");
            if (userIds.indexOf(userId) === -1) userIds.push(userId);
        });
        shaping = true;
        Promise.all(
            userIds.map(function (userId) {
                return Promise.resolve(bridge.cssFor(userId)).then(
                    function (css) {
                        var selector = "[data-type][aria-label=" + cssString(userId) + "][aria-label]";
                        var avatar = declarations(css && css.avatar);
                        var image = declarations(css && css.image);
                        return (
                            (avatar ? selector + " {" + avatar + "}\n" : "") +
                            (image ? selector + " img {" + image + "}\n" : "")
                        );
                    },
                    function () {
                        return "";
                    },
                );
            }),
        ).then(function (rules) {
            if (!shapeStyle) {
                shapeStyle = document.createElement("style");
                document.head.appendChild(shapeStyle);
            }
            var css = rules.join("");
            if (shapeStyle.textContent !== css) shapeStyle.textContent = css;
            shaping = false;
            if (shapeAgain) {
                shapeAgain = false;
                refreshShapes();
            }
        });
    }

    /** Refresh colours and shapes. */
    function refreshAll() {
        refreshColours();
        refreshShapes();
    }

    /** Refresh when someone joins (a new avatar appears), now and then, and when Holonet asks. */
    function watchColours() {
        var known = "";
        new MutationObserver(function () {
            var now = [];
            document.querySelectorAll('[data-type][aria-label^="@"]').forEach(function (avatar) {
                now.push(avatar.getAttribute("aria-label"));
            });
            var key = now.sort().join("|");
            if (key !== known) {
                known = key;
                refreshAll();
            }
        }).observe(document.body, {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: ["aria-label"],
        });
        setInterval(refreshAll, REFRESH_MS);
        window.holonetHologram = { refresh: refreshAll };
        refreshAll();
    }

    function start() {
        addFilter();
        watchTheme();
        watchColours();
    }

    if (document.body) start();
    else document.addEventListener("DOMContentLoaded", start);
})();
