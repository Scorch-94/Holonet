/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

/*
 * Holonet's shared YouTube player, loaded into the embedded Element Call page together with holonet-watch.css.
 *
 * Holonet (the parent window, same origin) keeps track of which video is on for everyone in the call, and offers
 * window.parent.holonetWatch (see src/holonet/watchTogetherBridge.ts). This script:
 *  - adds a "Watch together" button to Element Call's controls, which asks for a YouTube link;
 *  - shows the video above (or, in a wide window, beside) the call, with controls that work for everyone and a volume
 *    that is only yours;
 *  - keeps the video at the shared position, and shows the vote to end it.
 *
 * The video is YouTube's own embedded player in an iframe. It's controlled with the messages YouTube's player API uses,
 * sent directly, so no YouTube code runs inside Holonet. YouTube doesn't allow anything drawn on top of its player, so
 * the controls sit under it.
 *
 * Element Call's class names are hashed (such as _shareScreen_1ptja_136), so its controls are found by the readable
 * part. If a new Element Call renames them, the button is left out and /watch in the chat still works.
 */
(function () {
    "use strict";

    var PLAYER_ORIGIN = "https://www.youtube-nocookie.com";
    var VOLUME_KEY = "holonet_watch_volume";
    var DEFAULT_VOLUME = 50;
    /** How far from everyone else the video may be, in seconds, before it's moved */
    var MAX_DRIFT = 1;
    /** Moving the video makes it load, which can put it behind again: wait longer each time, up to the last */
    var SEEK_WAITS_MS = [2500, 5000, 10000];
    /** After telling the player something, its state isn't news for this long */
    var COMMAND_SETTLE_MS = 1500;
    /** YouTube's player states */
    var ENDED = 0;
    var PLAYING = 1;
    var PAUSED = 2;
    var BUFFERING = 3;

    var ICONS = {
        watch: "M4 4h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Zm0 2v10h16V6H4Zm6 1.8 5.2 3.2-5.2 3.2V7.8ZM7 20h10v2H7v-2Z",
        play: "M7 4.5v15a1 1 0 0 0 1.5.86l12-7.5a1 1 0 0 0 0-1.72l-12-7.5A1 1 0 0 0 7 4.5Z",
        pause: "M7 4h3a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Zm7 0h3a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-3a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Z",
        volume: "M3 9v6h4l5 5V4L7 9H3Zm13.5 3A4.5 4.5 0 0 0 14 7.97v8.05A4.5 4.5 0 0 0 16.5 12ZM14 3.23v2.06a7 7 0 0 1 0 13.42v2.06a9 9 0 0 0 0-17.54Z",
    };

    function bridge() {
        try {
            return window.parent !== window ? window.parent.holonetWatch : undefined;
        } catch {
            return undefined; // Not same-origin: no shared videos
        }
    }

    /** The call's room, from Element Call's parameters in the hash: #?roomId=...&userId=... */
    function roomId() {
        return new URLSearchParams(window.location.hash.replace(/^#\??/, "")).get("roomId");
    }

    /** Seconds as 1:05 or 1:02:03. */
    function formatTime(seconds) {
        var total = Math.max(0, Math.floor(seconds));
        var hours = Math.floor(total / 3600);
        var minutes = Math.floor((total % 3600) / 60);
        var padded = String(total % 60).padStart(2, "0");
        return hours ? hours + ":" + String(minutes).padStart(2, "0") + ":" + padded : minutes + ":" + padded;
    }

    /** Where the video should be right now, in seconds. */
    function sharedPosition(video, now) {
        return video.position + (video.playing ? Math.max(0, now - video.anchorTs) / 1000 : 0);
    }

    function readVolume() {
        try {
            var saved = window.localStorage.getItem(VOLUME_KEY);
            var volume = saved === null ? NaN : Number(saved);
            return volume >= 0 && volume <= 100 ? volume : DEFAULT_VOLUME;
        } catch {
            return DEFAULT_VOLUME;
        }
    }

    function el(tag, className, properties) {
        var element = document.createElement(tag);
        if (className) element.className = className;
        return Object.assign(element, properties || {});
    }

    function icon(name) {
        var ns = "http://www.w3.org/2000/svg";
        var svg = document.createElementNS(ns, "svg");
        svg.setAttribute("viewBox", "0 0 24 24");
        svg.setAttribute("width", "24");
        svg.setAttribute("height", "24");
        svg.setAttribute("fill", "currentColor");
        svg.setAttribute("aria-hidden", "true");
        var path = document.createElementNS(ns, "path");
        path.setAttribute("d", ICONS[name]);
        svg.appendChild(path);
        return svg;
    }

    function setLabel(button, label) {
        if (button.title === label) return;
        button.title = label;
        button.setAttribute("aria-label", label);
    }

    var ERRORS = {
        2: "That link doesn't lead to a video.",
        5: "YouTube couldn't play this video.",
        100: "This video is private or has been removed.",
        101: "This video can only be watched on YouTube.",
        150: "This video can only be watched on YouTube.",
        153: "YouTube wouldn't play the video in this app.",
    };

    /**
     * YouTube's embedded player, for one video.
     * @param video - The video, from the WatchView.
     * @param onState - Called when the player's state changes, with the new state.
     * @param onError - Called with YouTube's error number when it can't play the video.
     */
    function createPlayer(video, onState, onError) {
        var iframe = el("iframe", "holonet-watch-player", {
            title: "YouTube video",
            allow: "autoplay; encrypted-media",
            // YouTube only plays for pages that say where they are
            referrerPolicy: "strict-origin-when-cross-origin",
        });
        var params = {
            enablejsapi: 1,
            autoplay: video.playing ? 1 : 0,
            controls: 0,
            disablekb: 1,
            fs: 0,
            playsinline: 1,
            rel: 0,
            start: Math.floor(sharedPosition(video, Date.now())),
        };
        if (/^https?:$/.test(window.location.protocol)) params.origin = window.location.origin;
        iframe.src = PLAYER_ORIGIN + "/embed/" + video.videoId + "?" + new URLSearchParams(params);

        var player = {
            iframe: iframe,
            /** Whether YouTube answered */
            ready: false,
            state: undefined,
            duration: 0,
            title: "",
            live: false,
            /** Where the video is, in seconds */
            position: function (now) {
                return time + (player.state === PLAYING ? (now - timeAt) / 1000 : 0);
            },
            command: function (func, args) {
                post({ event: "command", func: func, args: args || [] });
            },
            destroy: function () {
                clearInterval(greeting);
                window.removeEventListener("message", onMessage);
                iframe.remove();
            },
        };
        var time = 0;
        var timeAt = 0;

        function post(message) {
            if (!iframe.contentWindow) return;
            message.id = "holonet-watch";
            message.channel = "widget";
            iframe.contentWindow.postMessage(JSON.stringify(message), PLAYER_ORIGIN);
        }

        function onMessage(event) {
            if (event.source !== iframe.contentWindow || event.origin !== PLAYER_ORIGIN) return;
            var message;
            try {
                message = typeof event.data === "string" ? JSON.parse(event.data) : event.data;
            } catch {
                return;
            }
            if (!message) return;
            if (message.event === "onError") return onError(Number(message.info));
            if (!player.ready) {
                player.ready = true;
                clearInterval(greeting);
                player.command("addEventListener", ["onError"]);
                player.command("addEventListener", ["onStateChange"]);
            }
            var info = message.event === "onStateChange" ? { playerState: message.info } : message.info;
            if (!info || typeof info !== "object") return;
            if (typeof info.duration === "number") player.duration = info.duration;
            if (info.videoData) {
                if (typeof info.videoData.title === "string") player.title = info.videoData.title;
                player.live = !!info.videoData.isLive;
            }
            if (typeof info.currentTime === "number") {
                time = info.currentTime;
                timeAt = Date.now();
            }
            if (typeof info.playerState === "number" && info.playerState !== player.state) {
                time = player.position(Date.now());
                timeAt = Date.now();
                player.state = info.playerState;
                onState(player.state);
            }
        }

        // The player only sends updates once it has been greeted, and misses greetings sent before it has loaded
        var greeting = setInterval(function () {
            post({ event: "listening" });
        }, 250);
        window.addEventListener("message", onMessage);
        return player;
    }

    /** Builds the video and its controls, and keeps them in step with Holonet. */
    function createPanel(holonet, room) {
        var video = null;
        var silenced = false;
        var player = null;
        var volume = readVolume();
        var lastCommandAt = 0;
        var lastSeekAt = 0;
        var seekTries = 0;
        var hasPlayed = false;
        var dragging = false;
        var failed = false;

        var panel = el("section", "holonet-watch");
        panel.setAttribute("aria-label", "Watch together");
        var stage = el("div", "holonet-watch-stage");
        var problem = el("p", "holonet-watch-problem");
        problem.setAttribute("role", "status");
        var bar = el("div", "holonet-watch-bar");
        var heading = el("div", "holonet-watch-heading");
        var title = el("span", "holonet-watch-title");
        var starter = el("span", "holonet-watch-starter");
        heading.append(title, starter);
        var playButton = el("button", "holonet-watch-button", { type: "button" });
        var clock = el("span", "holonet-watch-clock");
        var seek = el("input", "holonet-watch-seek", { type: "range", min: "0", max: "0", step: "1", value: "0" });
        seek.setAttribute("aria-label", "Position in the video, for everyone");
        var volumeBox = el("label", "holonet-watch-volume", { title: "Video volume, only for you" });
        var volumeSlider = el("input", "", { type: "range", min: "0", max: "100", step: "1", value: String(volume) });
        volumeSlider.setAttribute("aria-label", "Video volume, only for you");
        volumeBox.append(icon("volume"), volumeSlider);
        var voteButton = el("button", "holonet-watch-vote", { type: "button" });
        var controls = el("div", "holonet-watch-controls");
        controls.append(playButton, clock, seek, volumeBox, voteButton);
        bar.append(heading, controls, problem);
        panel.append(stage, bar);

        function report(promise) {
            promise.then(
                function () {
                    if (!failed) problem.textContent = "";
                },
                function (error) {
                    problem.textContent = (error && error.message) || String(error);
                },
            );
        }

        function tell(func, args) {
            lastCommandAt = Date.now();
            player.command(func, args);
        }

        function applyVolume() {
            if (!player) return;
            player.command("setVolume", [volume]);
            player.command(silenced || volume === 0 ? "mute" : "unMute");
        }

        function setPlayback(playing, position) {
            // Leave the player alone until everyone, this app included, hears about it
            lastCommandAt = lastSeekAt = Date.now();
            report(holonet.setPlayback(room, playing, position));
        }

        function onState(state) {
            if (state === PLAYING && !hasPlayed) {
                hasPlayed = true;
                applyVolume();
            }
            if (state === ENDED) {
                if (hasPlayed) report(holonet.ended(room, video.session, "finished"));
                return;
            }
            // Clicking the video itself pauses or plays it: do the same for everyone. Only when the click was in the
            // video, so adverts and slow connections don't pause it for the others.
            if (Date.now() - lastCommandAt < COMMAND_SETTLE_MS || document.activeElement !== player.iframe) return;
            if (state === PAUSED && hasPlayed && video.playing) {
                setPlayback(false, player.position(Date.now()));
                player.iframe.blur();
            } else if (state === PLAYING && !video.playing) {
                setPlayback(true, player.position(Date.now()));
                player.iframe.blur();
            }
        }

        function onError(code) {
            failed = true;
            problem.textContent = ERRORS[code] || "YouTube couldn't play this video.";
            // If it doesn't play for whoever started it, it ends without a vote. For others it may be a country limit.
            if (video.startedByYou) {
                var message = problem.textContent;
                holonet.ended(room, video.session, "failed").catch(function () {});
                openDialog(holonet, room, message);
            }
        }

        /** Puts the player where the video should be. */
        function sync() {
            if (!player || !player.ready || failed) return;
            var now = Date.now();
            var target = sharedPosition(video, now);
            if (player.duration && !player.live && target > player.duration + 3) {
                // It finished while this player was still catching up
                if (video.playing) holonet.ended(room, video.session, "finished").catch(function () {});
                return;
            }
            if (now - lastCommandAt < COMMAND_SETTLE_MS) return;
            var state = player.state;
            if (video.playing && now >= video.anchorTs && state !== PLAYING && state !== BUFFERING && state !== ENDED) {
                tell("playVideo");
            } else if (!video.playing && (state === PLAYING || state === BUFFERING)) {
                tell("pauseVideo");
            }
            if (player.live || state === ENDED || (video.playing && state !== PLAYING)) return;
            var drift = Math.abs(player.position(now) - target);
            if (drift <= MAX_DRIFT) {
                if (now - lastSeekAt > SEEK_WAITS_MS[SEEK_WAITS_MS.length - 1]) seekTries = 0;
                return;
            }
            var wait = seekTries ? SEEK_WAITS_MS[Math.min(seekTries, SEEK_WAITS_MS.length) - 1] : 0;
            if (now - lastSeekAt < wait) return;
            seekTries++;
            lastSeekAt = now;
            tell("seekTo", [target, true]);
        }

        function render() {
            if (!video) return;
            var now = Date.now();
            var duration = player ? player.duration : 0;
            var position = dragging ? Number(seek.value) : sharedPosition(video, now);
            if (duration) position = Math.min(position, duration);
            var live = !!player && player.live;
            title.textContent = (player && player.title) || "YouTube video";
            title.title = title.textContent;
            starter.textContent = "Started by " + (video.startedByYou ? "you" : video.startedBy);
            clock.textContent = live ? "Live" : formatTime(position) + (duration ? " / " + formatTime(duration) : "");
            seek.hidden = live;
            seek.disabled = !duration;
            seek.max = String(Math.floor(duration));
            if (!dragging) seek.value = String(Math.floor(position));
            seek.setAttribute("aria-valuetext", formatTime(position));

            var playing = String(video.playing);
            if (playButton.dataset.playing !== playing) {
                playButton.dataset.playing = playing;
                playButton.replaceChildren(icon(video.playing ? "pause" : "play"));
            }
            setLabel(playButton, video.playing ? "Pause for everyone" : "Play for everyone");

            var count = video.votesNeeded > 1 ? " " + video.votes + "/" + video.votesNeeded : "";
            var label = video.votesNeeded > 1 ? (video.youVoted ? "Voted to end" : "Vote to end") : "End video";
            voteButton.textContent = label + count;
            voteButton.setAttribute("aria-pressed", String(video.youVoted));
            voteButton.dataset.asked = String(!video.youVoted && video.votes > 0);
            voteButton.title = video.youVoted
                ? "Take back your vote"
                : video.votesNeeded > 1
                  ? video.votesNeeded + " people have to vote to end the video for everyone"
                  : "You're the only one in the call";
        }

        playButton.addEventListener("click", function () {
            setPlayback(!video.playing, sharedPosition(video, Date.now()));
        });
        seek.addEventListener("input", function () {
            dragging = true;
            render();
        });
        seek.addEventListener("change", function () {
            dragging = false;
            seekTries = 0;
            setPlayback(video.playing, Number(seek.value));
        });
        volumeSlider.addEventListener("input", function () {
            volume = Number(volumeSlider.value);
            try {
                window.localStorage.setItem(VOLUME_KEY, String(volume));
            } catch {
                // Not remembered, but still applied
            }
            applyVolume();
        });
        voteButton.addEventListener("click", function () {
            report(holonet.vote(room, !video.youVoted));
        });

        setInterval(function () {
            if (!video) return;
            sync();
            render();
        }, 500);

        return {
            /** Shows what Holonet says is on. */
            update: function (view) {
                var next = view.video;
                var changed = (video && video.session) !== (next && next.session);
                if (changed && player) {
                    player.destroy();
                    player = null;
                }
                var moved = !changed && next && video && next.anchorTs !== video.anchorTs;
                video = next;
                document.body.classList.toggle("holonet-watching", !!video);
                if (!video) {
                    panel.remove();
                    return;
                }
                if (changed) {
                    applyThemeColour(panel);
                    failed = hasPlayed = dragging = false;
                    lastCommandAt = lastSeekAt = seekTries = 0;
                    problem.textContent = "";
                    document.body.appendChild(panel);
                    player = createPlayer(video, onState, onError);
                    stage.appendChild(player.iframe);
                } else if (moved) {
                    // Someone paused, played or skipped: follow straight away
                    lastCommandAt = lastSeekAt = seekTries = 0;
                    sync();
                }
                if (changed || silenced !== view.silenced) {
                    silenced = view.silenced;
                    applyVolume();
                }
                render();
            },
        };
    }

    /** Gives the sliders the accent colour of the Holonet theme, which Element Call's own page doesn't know. */
    function applyThemeColour(panel) {
        try {
            var style = window.parent.getComputedStyle(window.parent.document.body);
            panel.style.setProperty(
                "--holonet-watch-accent",
                style.getPropertyValue("--cpd-color-icon-accent-primary"),
            );
        } catch {
            // Keeps the default colour
        }
    }

    /** Asks for a YouTube link. */
    function openDialog(holonet, room, message) {
        var open = document.querySelector(".holonet-watch-dialog");
        if (open) open.remove();
        var dialog = el("dialog", "holonet-watch-dialog");
        dialog.setAttribute("aria-labelledby", "holonet-watch-dialog-title");
        var form = el("form");
        var heading = el("h2", "", { id: "holonet-watch-dialog-title", textContent: "Watch together" });
        var hint = el("p", "", {
            textContent: "The video plays for everyone in the call at the same time. It takes 2 votes to end it early.",
        });
        var input = el("input", "", { type: "text", placeholder: "Paste a YouTube link", autocomplete: "off" });
        input.setAttribute("aria-label", "YouTube link");
        input.required = true;
        var status = el("p", "holonet-watch-problem", { textContent: message || "" });
        status.setAttribute("role", "alert");
        var cancel = el("button", "holonet-watch-secondary", { type: "button", textContent: "Cancel" });
        var submit = el("button", "holonet-watch-primary", { type: "submit", textContent: "Play for everyone" });
        var buttons = el("div", "holonet-watch-dialog-buttons");
        buttons.append(cancel, submit);
        form.append(heading, hint, input, status, buttons);
        dialog.append(form);
        dialog.addEventListener("close", function () {
            dialog.remove();
        });
        // Element Call has keyboard shortcuts (m for mute, space to talk): keep typing away from them
        ["keydown", "keyup", "keypress"].forEach(function (type) {
            dialog.addEventListener(type, function (event) {
                event.stopPropagation();
            });
        });
        cancel.addEventListener("click", function () {
            dialog.close();
        });
        form.addEventListener("submit", function (event) {
            event.preventDefault();
            submit.disabled = true;
            status.textContent = "";
            holonet.start(room, input.value).then(
                function () {
                    dialog.close();
                },
                function (error) {
                    submit.disabled = false;
                    status.textContent = (error && error.message) || String(error);
                },
            );
        });
        document.body.appendChild(dialog);
        dialog.showModal();
    }

    function start() {
        var holonet = bridge();
        var room = roomId();
        if (!holonet || !room) return;
        var panel = createPanel(holonet, room);
        var canStart = false;
        var button = el("button", "holonet-watch-open", { type: "button" });
        button.appendChild(icon("watch"));
        setLabel(button, "Watch together");
        button.addEventListener("click", function () {
            openDialog(holonet, room);
        });

        /** Keeps the button next to Element Call's screen share button, which comes and goes. */
        function placeButton() {
            var share = document.querySelector(
                '[data-testid="footer-container"] > [class*="_buttons_"] > [class*="_shareScreen_"]',
            );
            if (!share || !canStart) {
                button.remove();
            } else if (share.nextSibling !== button) {
                share.after(button);
            }
        }
        new MutationObserver(placeButton).observe(document.body, { childList: true, subtree: true });

        var unsubscribe = holonet.subscribe(room, function (view) {
            canStart = view.canStart;
            placeButton();
            panel.update(view);
        });
        window.addEventListener("pagehide", unsubscribe);
    }

    if (document.body) start();
    else document.addEventListener("DOMContentLoaded", start);
})();
