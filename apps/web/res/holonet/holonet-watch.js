/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

/*
 * Holonet's shared YouTube videos and music, loaded into the embedded Element Call page together with
 * holonet-watch.css.
 *
 * Holonet (the parent window, same origin) keeps track of which video is on and which songs are in the music queue for
 * everyone in the call, and offers window.parent.holonetWatch (see src/holonet/watchTogetherBridge.ts). This script:
 *  - adds a "Videos and music" button to Element Call's controls, which opens a window with a place for videos and a
 *    separate one for music;
 *  - shows the video above (or, in a wide window, beside) the call, and the music in a small player in the corner, with
 *    controls that work for everyone and a volume that is only yours;
 *  - keeps both at the shared position, and shows the votes to end the video or skip the song.
 *
 * Both are YouTube's own embedded player in an iframe. It's controlled with the messages YouTube's player API uses,
 * sent directly, so no YouTube code runs inside Holonet. YouTube doesn't allow hiding its player, making it smaller
 * than 200 by 200 pixels or drawing anything on top of it, so the music has a small player and the controls sit next to
 * the players. Only one of them exists at a time: the music waits while a video is on.
 *
 * Element Call's class names are hashed (such as _shareScreen_1ptja_136), so its controls are found by the readable
 * part. If a new Element Call renames them, the button is left out and /watch in the chat still works.
 */
(function () {
    "use strict";

    var PLAYER_ORIGIN = "https://www.youtube-nocookie.com";
    /** Where your volumes are remembered, and what they start at. Music is quieter, to talk over. */
    var VIDEO_VOLUME = { key: "holonet_watch_volume", initial: 50 };
    var MUSIC_VOLUME = { key: "holonet_music_volume", initial: 25 };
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
        music: "M20 3v12.5a3.5 3.5 0 1 1-2-3.16V7.4l-8 1.7v8.4a3.5 3.5 0 1 1-2-3.16V5.5L20 3Z",
        remove: "m6.4 5 5.6 5.6L17.6 5 19 6.4 13.4 12l5.6 5.6-1.4 1.4-5.6-5.6L6.4 19 5 17.6l5.6-5.6L5 6.4 6.4 5Z",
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

    function readVolume(setting) {
        try {
            var saved = window.localStorage.getItem(setting.key);
            var volume = saved === null ? NaN : Number(saved);
            return volume >= 0 && volume <= 100 ? volume : setting.initial;
        } catch {
            return setting.initial;
        }
    }

    function errorMessage(error) {
        return (error && error.message) || String(error);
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

    /**
     * YouTube's player, kept at the position everyone shares. The video and the music each have one.
     * @param options.stage - The element to put the player in.
     * @param options.volume - Which volume setting it uses.
     * @param options.problem - The element that says what's wrong.
     * @param options.setPlayback - Plays or pauses for everyone, at a position. Returns a promise.
     * @param options.onFinished - Called when it played to the end. Returns a promise.
     * @param options.onFailed - Called with a message when YouTube won't play it.
     */
    function createSharedPlayer(options) {
        /** What's on: { id, videoId, playing, position, anchorTs }, or null */
        var media = null;
        var player = null;
        var silenced = false;
        var volume = readVolume(options.volume);
        var lastCommandAt = 0;
        var lastSeekAt = 0;
        var seekTries = 0;
        var hasPlayed = false;
        var failed = false;

        /** Shows a message when something didn't work, and clears it when it did. */
        function report(promise) {
            promise.then(
                function () {
                    if (!failed) options.problem.textContent = "";
                },
                function (error) {
                    options.problem.textContent = errorMessage(error);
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
            report(options.setPlayback(playing, position));
        }

        function onState(state) {
            if (state === PLAYING && !hasPlayed) {
                hasPlayed = true;
                applyVolume();
            }
            if (state === ENDED) {
                if (hasPlayed) report(options.onFinished());
                return;
            }
            // Clicking the video itself pauses or plays it: do the same for everyone. Only when the click was in the
            // video, so adverts and slow connections don't pause it for the others.
            if (Date.now() - lastCommandAt < COMMAND_SETTLE_MS || document.activeElement !== player.iframe) return;
            if (state === PAUSED && hasPlayed && media.playing) {
                setPlayback(false, player.position(Date.now()));
                player.iframe.blur();
            } else if (state === PLAYING && !media.playing) {
                setPlayback(true, player.position(Date.now()));
                player.iframe.blur();
            }
        }

        function onError(code) {
            failed = true;
            options.problem.textContent = ERRORS[code] || "YouTube couldn't play this video.";
            options.onFailed(options.problem.textContent);
        }

        /** Puts the player where it should be. */
        function sync() {
            if (!player || !player.ready || failed) return;
            var now = Date.now();
            var target = sharedPosition(media, now);
            if (player.duration && !player.live && target > player.duration + 3) {
                // It finished while this player was still catching up
                if (media.playing) options.onFinished().catch(function () {});
                return;
            }
            if (now - lastCommandAt < COMMAND_SETTLE_MS) return;
            var state = player.state;
            if (media.playing && now >= media.anchorTs && state !== PLAYING && state !== BUFFERING && state !== ENDED) {
                tell("playVideo");
            } else if (!media.playing && (state === PLAYING || state === BUFFERING)) {
                tell("pauseVideo");
            }
            if (player.live || state === ENDED || (media.playing && state !== PLAYING)) return;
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

        return {
            report: report,
            sync: sync,
            setPlayback: setPlayback,
            /** Where everyone is, in seconds, and what YouTube says about it. */
            status: function () {
                var duration = player ? player.duration : 0;
                var position = sharedPosition(media, Date.now());
                return {
                    position: duration ? Math.min(position, duration) : position,
                    duration: duration,
                    title: player ? player.title : "",
                    live: !!player && player.live,
                };
            },
            /** Shows something else, or follows a change to what's on. Returns whether it's something else. */
            show: function (next) {
                var changed = (media && media.id) !== (next && next.id);
                var moved = !changed && next && (next.anchorTs !== media.anchorTs || next.playing !== media.playing);
                media = next;
                if (changed) {
                    if (player) player.destroy();
                    player = null;
                    failed = hasPlayed = false;
                    lastCommandAt = lastSeekAt = seekTries = 0;
                    options.problem.textContent = "";
                    if (next) {
                        player = createPlayer(next, onState, onError);
                        options.stage.appendChild(player.iframe);
                        applyVolume();
                    }
                } else if (moved) {
                    // Someone paused, played or skipped: follow straight away
                    lastCommandAt = lastSeekAt = seekTries = 0;
                    sync();
                }
                return changed;
            },
            silence: function (value) {
                if (silenced === value) return;
                silenced = value;
                applyVolume();
            },
            /** A volume slider that's only yours. */
            volumeControl: function (label) {
                var box = el("label", "holonet-watch-volume", { title: label });
                var slider = el("input", "", { type: "range", min: "0", max: "100", step: "1" });
                slider.value = String(volume);
                slider.setAttribute("aria-label", label);
                slider.addEventListener("input", function () {
                    volume = Number(slider.value);
                    try {
                        window.localStorage.setItem(options.volume.key, String(volume));
                    } catch {
                        // Not remembered, but still applied
                    }
                    applyVolume();
                });
                box.append(icon("volume"), slider);
                return box;
            },
        };
    }

    /** Makes a button show play or pause, for everyone. */
    function renderPlayButton(button, playing) {
        if (button.dataset.playing !== String(playing)) {
            button.dataset.playing = String(playing);
            button.replaceChildren(icon(playing ? "pause" : "play"));
        }
        setLabel(button, playing ? "Pause for everyone" : "Play for everyone");
    }

    /**
     * Makes a button show a vote.
     * @param words - What it says: { act: "End video", vote: "Vote to end", voted: "Voted to end", why: "..." }.
     */
    function renderVoteButton(button, votes, words) {
        var needed = votes.votesNeeded;
        var label = needed > 1 ? (votes.youVoted ? words.voted : words.vote) : words.act;
        button.textContent = label + (needed > 1 ? " " + votes.votes + "/" + needed : "");
        button.setAttribute("aria-pressed", String(votes.youVoted));
        button.dataset.asked = String(!votes.youVoted && votes.votes > 0);
        button.title = votes.youVoted
            ? "Take back your vote"
            : needed > 1
              ? needed + " people have to vote to " + words.why
              : "You're the only one in the call";
    }

    /** Builds the video and its controls, and keeps them in step with Holonet. */
    function createVideoPanel(holonet, room, openWindow) {
        var video = null;
        var dragging = false;

        var panel = el("section", "holonet-watch");
        panel.setAttribute("aria-label", "Shared video");
        var stage = el("div", "holonet-watch-stage");
        var problem = el("p", "holonet-watch-problem");
        problem.setAttribute("role", "status");
        var shared = createSharedPlayer({
            stage: stage,
            volume: VIDEO_VOLUME,
            problem: problem,
            setPlayback: function (playing, position) {
                return holonet.setPlayback(room, playing, position);
            },
            onFinished: function () {
                return holonet.ended(room, video.session, "finished");
            },
            onFailed: function (message) {
                // If it doesn't play for whoever started it, it ends without a vote. For others it may be a country
                // limit.
                if (!video.startedByYou) return;
                holonet.ended(room, video.session, "failed").catch(function () {});
                openWindow({ video: message });
            },
        });
        var bar = el("div", "holonet-watch-bar");
        var heading = el("div", "holonet-watch-heading");
        var title = el("span", "holonet-watch-title");
        var starter = el("span", "holonet-watch-starter");
        heading.append(title, starter);
        var playButton = el("button", "holonet-watch-button", { type: "button" });
        var clock = el("span", "holonet-watch-clock");
        var seek = el("input", "holonet-watch-seek", { type: "range", min: "0", max: "0", step: "1", value: "0" });
        seek.setAttribute("aria-label", "Position in the video, for everyone");
        var voteButton = el("button", "holonet-watch-vote", { type: "button" });
        var controls = el("div", "holonet-watch-controls");
        controls.append(playButton, clock, seek, shared.volumeControl("Video volume, only for you"), voteButton);
        bar.append(heading, controls, problem);
        panel.append(stage, bar);

        function render() {
            if (!video) return;
            var status = shared.status();
            var position = dragging ? Number(seek.value) : status.position;
            title.textContent = status.title || "YouTube video";
            title.title = title.textContent;
            starter.textContent = "Started by " + (video.startedByYou ? "you" : video.startedBy);
            clock.textContent = status.live
                ? "Live"
                : formatTime(position) + (status.duration ? " / " + formatTime(status.duration) : "");
            seek.hidden = status.live;
            seek.disabled = !status.duration;
            seek.max = String(Math.floor(status.duration));
            if (!dragging) seek.value = String(Math.floor(position));
            seek.setAttribute("aria-valuetext", formatTime(position));
            renderPlayButton(playButton, video.playing);
            renderVoteButton(voteButton, video, {
                act: "End video",
                vote: "Vote to end",
                voted: "Voted to end",
                why: "end the video for everyone",
            });
        }

        playButton.addEventListener("click", function () {
            shared.setPlayback(!video.playing, sharedPosition(video, Date.now()));
        });
        seek.addEventListener("input", function () {
            dragging = true;
            render();
        });
        seek.addEventListener("change", function () {
            dragging = false;
            shared.setPlayback(video.playing, Number(seek.value));
        });
        voteButton.addEventListener("click", function () {
            shared.report(holonet.vote(room, !video.youVoted));
        });

        setInterval(function () {
            if (!video) return;
            shared.sync();
            render();
        }, 500);

        return {
            /** Shows what Holonet says is on. */
            update: function (view) {
                video = view.video;
                document.body.classList.toggle("holonet-watching", !!video);
                if (!video) {
                    dragging = false;
                    panel.remove();
                } else if (!panel.isConnected) {
                    applyThemeColour(panel);
                    document.body.appendChild(panel);
                }
                if (shared.show(video && Object.assign({ id: video.session }, video))) dragging = false;
                shared.silence(view.silenced);
                render();
            },
        };
    }

    /** Builds the small music player in the corner, and keeps it in step with Holonet. */
    function createMusicPanel(holonet, room, openWindow) {
        /** The song that's playing here, or null while there's none or a video is on */
        var song = null;
        var upNext = [];

        var panel = el("section", "holonet-music");
        panel.setAttribute("aria-label", "Shared music");
        var stage = el("div", "holonet-music-stage");
        var problem = el("p", "holonet-watch-problem");
        problem.setAttribute("role", "status");
        var shared = createSharedPlayer({
            stage: stage,
            volume: MUSIC_VOLUME,
            problem: problem,
            setPlayback: function (playing) {
                return holonet.setMusicPlaying(room, playing);
            },
            onFinished: function () {
                return holonet.songEnded(room, song.song, "finished");
            },
            onFailed: function (message) {
                var yours = song.addedByYou;
                var name = song.title;
                holonet.songEnded(room, song.song, "failed").catch(function () {});
                if (yours) openWindow({ music: (name ? "\u201c" + name + "\u201d: " : "") + message });
            },
        });
        var title = el("div", "holonet-watch-title");
        var adder = el("div", "holonet-watch-starter");
        var progress = el("div", "holonet-music-progress");
        progress.setAttribute("aria-hidden", "true");
        var progressFill = el("div");
        progress.appendChild(progressFill);
        var playButton = el("button", "holonet-watch-button", { type: "button" });
        var skipButton = el("button", "holonet-watch-vote", { type: "button" });
        var buttons = el("div", "holonet-watch-controls");
        buttons.append(playButton, skipButton);
        var queueButton = el("button", "holonet-music-queue", { type: "button" });
        var details = el("div", "holonet-music-details");
        details.append(
            title,
            adder,
            progress,
            buttons,
            shared.volumeControl("Music volume, only for you"),
            queueButton,
            problem,
        );
        panel.append(stage, details);

        function render() {
            if (!song) return;
            var status = shared.status();
            title.textContent = song.title || status.title || "YouTube video";
            title.title = title.textContent;
            adder.textContent = "Added by " + (song.addedByYou ? "you" : song.addedBy);
            progressFill.style.width = (status.duration ? (100 * status.position) / status.duration : 0) + "%";
            renderPlayButton(playButton, song.playing);
            if (song.addedByYou) {
                skipButton.textContent = "Skip";
                skipButton.title = "You added this song, so you can skip it";
                skipButton.dataset.asked = "false";
                skipButton.removeAttribute("aria-pressed");
            } else {
                renderVoteButton(skipButton, song, {
                    act: "Skip",
                    vote: "Skip?",
                    voted: "Voted",
                    why: "skip the song for everyone",
                });
            }
            queueButton.textContent = upNext.length ? "Up next: " + upNext.length : "Add a song";
            queueButton.title = upNext.length ? "See the queue or add a song" : "Add a song";
        }

        playButton.addEventListener("click", function () {
            shared.setPlayback(!song.playing);
        });
        skipButton.addEventListener("click", function () {
            shared.report(
                song.addedByYou ? holonet.removeSong(room, song.song) : holonet.voteSkip(room, !song.youVoted),
            );
        });
        queueButton.addEventListener("click", function () {
            openWindow();
        });

        setInterval(function () {
            if (!song) return;
            shared.sync();
            render();
        }, 500);

        return {
            /** Shows what Holonet says is on. */
            update: function (view) {
                // While a video is on, the player goes away: YouTube allows only one that plays by itself
                song = view.music.waiting ? null : view.music.current;
                upNext = view.music.upNext;
                document.body.classList.toggle("holonet-music-playing", !!song);
                if (!song) {
                    panel.remove();
                } else if (!panel.isConnected) {
                    applyThemeColour(panel);
                    document.body.appendChild(panel);
                }
                shared.show(song && Object.assign({ id: song.song }, song));
                shared.silence(view.silenced);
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

    /**
     * A field for a YouTube link with a button.
     * @param options - { label, placeholder, submit, send(link): promise, onSent() }.
     */
    function createLinkForm(options) {
        var form = el("form");
        var input = el("input", "", { type: "text", placeholder: options.placeholder, autocomplete: "off" });
        input.setAttribute("aria-label", options.label);
        input.required = true;
        var submit = el("button", "holonet-watch-primary", { type: "submit", textContent: options.submit });
        var status = el("p", "holonet-watch-problem");
        status.setAttribute("role", "alert");
        form.append(input, submit, status);
        form.addEventListener("submit", function (event) {
            event.preventDefault();
            submit.disabled = true;
            status.textContent = "";
            options.send(input.value).then(
                function () {
                    submit.disabled = false;
                    input.value = "";
                    options.onSent();
                },
                function (error) {
                    submit.disabled = false;
                    status.textContent = errorMessage(error);
                },
            );
        });
        return { form: form, input: input, status: status };
    }

    /** The window with a place for videos and a separate one for music. */
    function createWindow(holonet, room) {
        var view = null;
        var dialog = el("dialog", "holonet-watch-dialog");
        dialog.setAttribute("aria-label", "Videos and music");

        function section(name, text) {
            var element = el("section");
            var heading = el("h2", "", { id: "holonet-watch-dialog-" + name.toLowerCase() });
            heading.append(icon(name === "Videos" ? "watch" : "music"), name);
            element.setAttribute("aria-labelledby", heading.id);
            element.append(heading, el("p", "", { textContent: text }));
            return element;
        }

        var videoForm = createLinkForm({
            label: "YouTube link for a video",
            placeholder: "Paste a YouTube link",
            submit: "Play for everyone",
            send: function (link) {
                return holonet.start(room, link);
            },
            onSent: function () {
                dialog.close();
            },
        });
        var videoOn = el("p", "holonet-watch-note");
        var videos = section("Videos", "Watch together, in a big player. It takes 2 votes to end a video early.");
        videos.append(videoForm.form, videoOn);

        var musicForm = createLinkForm({
            label: "YouTube link for a song",
            placeholder: "Paste a YouTube or YouTube Music link",
            submit: "Add to queue",
            send: function (link) {
                return holonet.addSong(room, link);
            },
            onSent: function () {
                musicForm.input.focus();
            },
        });
        var waiting = el("p", "holonet-watch-note", { textContent: "The music waits until the video ends." });
        var empty = el("p", "holonet-watch-note", { textContent: "No songs yet." });
        var list = el("ol", "holonet-music-list");
        list.setAttribute("aria-label", "Music queue");
        var music = section("Music", "Listen together, in a small player. Everyone can add songs to the queue.");
        music.append(musicForm.form, waiting, empty, list);

        var close = el("button", "holonet-watch-secondary", { type: "button", textContent: "Close" });
        close.addEventListener("click", function () {
            dialog.close();
        });
        var sections = el("div", "holonet-watch-sections");
        sections.append(videos, music);
        var footer = el("div", "holonet-watch-dialog-buttons");
        footer.append(close);
        dialog.append(sections, footer);
        dialog.addEventListener("close", function () {
            dialog.remove();
        });
        // Element Call has keyboard shortcuts (m for mute, space to talk): keep typing away from them
        ["keydown", "keyup", "keypress"].forEach(function (type) {
            dialog.addEventListener(type, function (event) {
                event.stopPropagation();
            });
        });

        function songRow(song, isCurrent) {
            var row = el("li");
            var words = el("div", "holonet-music-song");
            var name = el("div", "holonet-watch-title", { textContent: song.title || "YouTube video" });
            name.title = name.textContent;
            var who = "Added by " + (song.addedByYou ? "you" : song.addedBy);
            words.append(
                name,
                el("div", "holonet-watch-starter", { textContent: (isCurrent ? "Now playing \u00b7 " : "") + who }),
            );
            row.append(words);
            if (song.addedByYou) {
                var remove = el("button", "holonet-music-remove", { type: "button" });
                remove.append(icon("remove"));
                setLabel(remove, "Remove " + name.textContent);
                remove.addEventListener("click", function () {
                    musicForm.status.textContent = "";
                    holonet.removeSong(room, song.song).catch(function (error) {
                        musicForm.status.textContent = errorMessage(error);
                    });
                });
                row.append(remove);
            }
            return row;
        }

        /** The songs in the list, so it's only rebuilt (losing focus) when they change */
        var listed = "";
        function render() {
            var video = view.video;
            videoForm.form.hidden = !!video;
            videoOn.hidden = !video;
            if (video) {
                videoOn.textContent =
                    (video.startedByYou ? "Your video" : video.startedBy + "'s video") +
                    " is on. End it first to start another.";
            }
            var current = view.music.current;
            waiting.hidden = !current || !view.music.waiting;
            empty.hidden = !!current;
            var songs = current ? [current].concat(view.music.upNext) : [];
            var key = JSON.stringify([
                view.music.waiting,
                songs.map(function (song) {
                    return [song.song, song.title, song.addedBy];
                }),
            ]);
            if (key === listed) return;
            listed = key;
            list.replaceChildren.apply(
                list,
                songs.map(function (song, index) {
                    return songRow(song, index === 0 && !view.music.waiting);
                }),
            );
        }

        return {
            update: function (next) {
                view = next;
                if (!view.inCall && dialog.open) dialog.close();
                render();
            },
            /** Opens the window, if it isn't open, with messages about the last { video, music }. */
            open: function (messages) {
                videoForm.status.textContent = (messages && messages.video) || "";
                musicForm.status.textContent = (messages && messages.music) || "";
                if (dialog.open) return;
                applyThemeColour(dialog);
                document.body.appendChild(dialog);
                dialog.showModal();
            },
        };
    }

    function start() {
        var holonet = bridge();
        var room = roomId();
        if (!holonet || !room) return;
        var mediaWindow = createWindow(holonet, room);
        var parts = [
            mediaWindow,
            createVideoPanel(holonet, room, mediaWindow.open),
            createMusicPanel(holonet, room, mediaWindow.open),
        ];
        var inCall = false;
        var button = el("button", "holonet-watch-open", { type: "button" });
        button.appendChild(icon("watch"));
        setLabel(button, "Videos and music");
        button.addEventListener("click", function () {
            mediaWindow.open();
        });

        /** Keeps the button next to Element Call's screen share button, which comes and goes. */
        function placeButton() {
            var share = document.querySelector(
                '[data-testid="footer-container"] > [class*="_buttons_"] > [class*="_shareScreen_"]',
            );
            if (!share || !inCall) {
                button.remove();
                return;
            }
            // Element Call's buttons are smaller in small windows
            if (share.offsetWidth) button.style.width = button.style.height = share.offsetWidth + "px";
            if (share.nextSibling !== button) share.after(button);
        }
        new MutationObserver(placeButton).observe(document.body, { childList: true, subtree: true });

        var unsubscribe = holonet.subscribe(room, function (view) {
            inCall = view.inCall;
            placeButton();
            parts.forEach(function (part) {
                part.update(view);
            });
        });
        window.addEventListener("pagehide", unsubscribe);
    }

    if (document.body) start();
    else document.addEventListener("DOMContentLoaded", start);
})();
