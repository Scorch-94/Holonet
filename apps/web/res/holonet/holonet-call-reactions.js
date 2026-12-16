/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

/*
 * Holonet sound emojis, loaded into the embedded Element Call page together with holonet-call-reactions.css.
 *
 * Soundboard sounds that have a picture are sound emojis (see src/holonet/callReactions.ts). This script:
 *  - adds them to Element Call's reaction menu, after its own reactions. It asks Holonet (the parent window, same
 *    origin) for them through window.parent.holonetSoundEmojis.list(), each time the menu opens, and sends one with
 *    window.parent.holonetSoundEmojis.react(roomId, name), which plays its sound into the call for everyone;
 *  - floats a sound emoji's picture up over the call when Holonet calls window.holonetCallReactions.show(image, label),
 *    for your own sound emojis and everyone else's.
 *
 * Element Call's class names are hashed (such as _reactionPopupMenu_1pt6p_5), so the menu is found by the readable
 * part of its class names. If a new Element Call renames them, the sound emojis are simply left out of the menu.
 */
(function () {
    "use strict";

    var SECTION_CLASS = "holonet-sound-emojis";
    var OVERLAY_ID = "holonet-sound-emoji-overlay";
    var SHOW_MS = 4000;

    function bridge() {
        try {
            return window.parent !== window ? window.parent.holonetSoundEmojis : undefined;
        } catch (e) {
            return undefined; // Not same-origin: no sound emojis
        }
    }

    /** The call's room, from Element Call's parameters in the hash: #?roomId=...&userId=... */
    function roomId() {
        return new URLSearchParams(window.location.hash.replace(/^#\??/, "")).get("roomId");
    }

    function hashedClass(element, name) {
        if (!element) return "";
        for (var i = 0; i < element.classList.length; i++) {
            if (element.classList[i].indexOf("_" + name + "_") === 0) return element.classList[i];
        }
        return "";
    }

    /** Closes Element Call's reaction menu, as it does after you pick one of its own reactions. */
    function closeMenu(menu) {
        var target = menu.ownerDocument.activeElement || menu;
        target.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true }));
    }

    /** Adds the sound emojis to an open reaction menu (Element Call's div with the reaction sections). */
    function fillMenu(popup) {
        if (popup.querySelector("." + SECTION_CLASS) || popup.hasAttribute("data-holonet-loading")) return;
        var holonet = bridge();
        if (!holonet) return;
        popup.setAttribute("data-holonet-loading", "");
        holonet
            .list()
            .then(function (emojis) {
                popup.removeAttribute("data-holonet-loading");
                if (!emojis.length || !popup.isConnected || popup.querySelector("." + SECTION_CLASS)) return;

                // Look like Element Call's own reactions: copy the classes of its list and buttons
                var theirMenu = popup.querySelector('[class*="_reactionsMenu_"]');
                var theirButton = theirMenu && theirMenu.querySelector("button");
                var theirSeparator = popup.querySelector('[class*="_verticalSeperator_"]');

                var separator = document.createElement("div");
                separator.className =
                    (theirSeparator ? theirSeparator.className : "") + " " + SECTION_CLASS + "-separator";
                separator.setAttribute("aria-hidden", "true");

                var section = document.createElement("section");
                section.className =
                    SECTION_CLASS + " " + hashedClass(theirMenu && theirMenu.parentElement, "reactionsMenuSection");
                var list = document.createElement("menu");
                list.className = hashedClass(theirMenu, "reactionsMenu");
                list.setAttribute("aria-label", "Sound emojis");
                var status = document.createElement("p");
                status.className = SECTION_CLASS + "-status";
                status.setAttribute("role", "status");

                emojis.forEach(function (emoji) {
                    var item = document.createElement("li");
                    var button = document.createElement("button");
                    button.type = "button";
                    button.className = (theirButton ? theirButton.className : "") + " " + SECTION_CLASS + "-button";
                    button.title = emoji.name;
                    button.setAttribute("aria-label", emoji.name);
                    var picture = document.createElement("img");
                    picture.src = emoji.image;
                    picture.alt = "";
                    picture.draggable = false;
                    button.appendChild(picture);
                    button.addEventListener("click", function () {
                        var id = roomId();
                        if (!id) return;
                        button.disabled = true;
                        status.textContent = "";
                        holonet.react(id, emoji.name).then(
                            function () {
                                button.disabled = false;
                                closeMenu(popup);
                            },
                            function (error) {
                                button.disabled = false;
                                status.textContent = (error && error.message) || String(error);
                            },
                        );
                    });
                    item.appendChild(button);
                    list.appendChild(item);
                });

                section.appendChild(list);
                section.appendChild(status);
                // After Element Call's reactions, before its "show more" button (the menu's last section)
                var showMore = popup.lastElementChild;
                popup.insertBefore(separator, showMore);
                popup.insertBefore(section, showMore);
            })
            .catch(function (error) {
                popup.removeAttribute("data-holonet-loading");
                console.warn("Holonet: couldn't list the sound emojis", error);
            });
    }

    function overlay() {
        var element = document.getElementById(OVERLAY_ID);
        if (!element) {
            element = document.createElement("div");
            element.id = OVERLAY_ID;
            element.setAttribute("aria-live", "polite");
            document.body.appendChild(element);
        }
        return element;
    }

    window.holonetCallReactions = {
        /**
         * Floats a sound emoji up over the call.
         * @param {string} image - URL of the picture.
         * @param {string} label - Who sent it.
         */
        show: function (image, label) {
            var item = document.createElement("div");
            item.className = "holonet-sound-emoji";
            // Somewhere along the bottom, away from the edges
            item.style.left = 10 + Math.random() * 75 + "%";
            var picture = document.createElement("img");
            picture.src = image;
            picture.alt = "";
            var name = document.createElement("span");
            name.textContent = label;
            item.appendChild(picture);
            item.appendChild(name);
            overlay().appendChild(item);
            setTimeout(function () {
                item.remove();
            }, SHOW_MS);
        },
    };

    function fillMenus() {
        var popups = document.querySelectorAll('[class*="_reactionPopupMenu_"]');
        for (var i = 0; i < popups.length; i++) fillMenu(popups[i]);
    }

    function start() {
        fillMenus();
        new MutationObserver(fillMenus).observe(document.body, { childList: true, subtree: true });
    }

    if (document.body) start();
    else document.addEventListener("DOMContentLoaded", start);
})();
