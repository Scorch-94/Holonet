/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

/*
 * Holonet soundboard, loaded into the embedded Element Call page before Element Call itself.
 *
 * It wraps getUserMedia so the microphone track Element Call sends is a mix of the real microphone
 * and a soundboard channel. Holonet (the parent window, same origin) plays a sound into the call by
 * calling window.holonetSoundboard.play(arrayBuffer). Everyone in the call hears it through the
 * player's own microphone track, so it works with encrypted calls and with any client, including
 * Element X. Sounds are silenced while the player is muted, like their voice.
 */
(function () {
    "use strict";

    var mediaDevices = navigator.mediaDevices;
    if (!mediaDevices || !mediaDevices.getUserMedia) return;

    var originalGetUserMedia = mediaDevices.getUserMedia.bind(mediaDevices);
    var context = null;
    var bus = null; // Every sound goes through this node into each mixed microphone track
    var activeMixes = 0;
    var MAX_SECONDS = 15;

    function ensureContext() {
        if (!context) {
            context = new AudioContext();
            bus = context.createGain();
        }
        return context;
    }

    /** Wraps a real microphone track in a track that also carries the soundboard. */
    function mixMicrophone(micTrack) {
        var ctx = ensureContext();
        var destination = ctx.createMediaStreamDestination();
        var micSource = ctx.createMediaStreamSource(new MediaStream([micTrack]));
        micSource.connect(destination);
        bus.connect(destination);
        activeMixes++;

        var mixed = destination.stream.getAudioTracks()[0];
        var stopMixed = mixed.stop.bind(mixed);
        var stopped = false;
        mixed.stop = function () {
            if (stopped) return;
            stopped = true;
            stopMixed();
            micTrack.stop();
            micSource.disconnect();
            try {
                bus.disconnect(destination);
            } catch (e) {
                // Already disconnected
            }
            activeMixes--;
        };

        // Element Call reads the device and settings from the track: report the real microphone's
        mixed.getSettings = function () {
            return micTrack.getSettings();
        };
        mixed.getConstraints = function () {
            return micTrack.getConstraints();
        };
        mixed.getCapabilities = function () {
            return micTrack.getCapabilities ? micTrack.getCapabilities() : {};
        };
        mixed.applyConstraints = function (constraints) {
            return micTrack.applyConstraints(constraints);
        };
        Object.defineProperty(mixed, "label", {
            get: function () {
                return micTrack.label;
            },
        });
        micTrack.addEventListener("ended", function () {
            mixed.stop();
            mixed.dispatchEvent(new Event("ended"));
        });
        return mixed;
    }

    mediaDevices.getUserMedia = function (constraints) {
        return originalGetUserMedia(constraints).then(function (stream) {
            var micTrack = constraints && constraints.audio ? stream.getAudioTracks()[0] : undefined;
            if (!micTrack) return stream;
            try {
                var mixed = mixMicrophone(micTrack);
                return new MediaStream([mixed].concat(stream.getVideoTracks()));
            } catch (e) {
                console.warn("Holonet soundboard: couldn't mix the microphone, using it directly", e);
                return stream;
            }
        });
    };

    window.holonetSoundboard = {
        /** Whether a microphone in this call can carry sounds (the player has joined with audio). */
        isReady: function () {
            return activeMixes > 0;
        },

        /**
         * Plays a sound into the call, and locally so the player hears it too.
         * @param {ArrayBuffer} data - The encoded sound file.
         * @param {number} [volume] - 0 to 1.
         * @returns {Promise<void>} Resolves when the sound starts.
         */
        play: function (data, volume) {
            var ctx = ensureContext();
            var resume = ctx.state === "suspended" ? ctx.resume() : Promise.resolve();
            return resume
                .then(function () {
                    return ctx.decodeAudioData(data);
                })
                .then(function (buffer) {
                    if (buffer.duration > MAX_SECONDS) {
                        throw new Error("Sound is longer than " + MAX_SECONDS + " seconds");
                    }
                    var source = ctx.createBufferSource();
                    source.buffer = buffer;
                    var gain = ctx.createGain();
                    gain.gain.value = typeof volume === "number" ? volume : 0.7;
                    source.connect(gain);
                    gain.connect(bus);
                    gain.connect(ctx.destination);
                    source.start();
                });
        },
    };
})();
