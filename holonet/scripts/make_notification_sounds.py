# Copyright 2026 Holonet contributors
#
# SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
# Please see LICENSE files in the repository root for full details.

"""Make the notification sounds bundled with Holonet.

Usage: make_notification_sounds.py <output folder>

Every sound is made from scratch here (sine waves and a plucked string), so they are Holonet's own work under the
repository's licence: no samples are taken from anywhere else. Writes notification-<id>.mp3 for each sound, using
ffmpeg. The app's list of sounds is apps/web/src/holonet/notificationSounds.ts; keep the ids in step.

The committed files live in apps/web/res/media/holonet/. Run again only to change a sound.
"""

import math
import os
import random
import struct
import subprocess
import sys
import tempfile
import wave

RATE = 44100


def silence(seconds):
    return [0.0] * int(RATE * seconds)


def bell(freq, seconds, decay, partials=((1.0, 1.0), (2.76, 0.35), (5.4, 0.12))):
    """A struck bell: a few inharmonic partials, each fading faster than the one below it."""
    out = []
    for n in range(int(RATE * seconds)):
        t = n / RATE
        attack = min(1.0, t / 0.004)
        value = 0.0
        for ratio, level in partials:
            value += level * math.sin(2 * math.pi * freq * ratio * t) * math.exp(-t * decay * ratio)
        out.append(attack * value)
    return out


def glide(start, end, seconds, decay):
    """A sine that slides from one pitch to another: the 'droplet' sound."""
    out = []
    phase = 0.0
    for n in range(int(RATE * seconds)):
        t = n / RATE
        freq = end + (start - end) * math.exp(-t * 40)
        phase += 2 * math.pi * freq / RATE
        attack = min(1.0, t / 0.003)
        out.append(attack * math.sin(phase) * math.exp(-t * decay))
    return out


def beep(freq, seconds, harmonics=3, vibrato=0.0):
    """A short soft square-ish beep with a few odd harmonics and gentle edges."""
    out = []
    phase = 0.0
    total = int(RATE * seconds)
    for n in range(total):
        t = n / RATE
        f = freq * (1 + vibrato * math.sin(2 * math.pi * 30 * t))
        phase += 2 * math.pi * f / RATE
        value = sum(math.sin((2 * k + 1) * phase) / (2 * k + 1) ** 2 for k in range(harmonics))
        edge = min(1.0, t / 0.005, (total - n) / RATE / 0.02)
        out.append(edge * value)
    return out


def pluck(freq, seconds, seed):
    """A plucked string (Karplus-Strong)."""
    rng = random.Random(seed)
    period = int(RATE / freq)
    ring = [rng.uniform(-1, 1) for _ in range(period)]
    out = []
    for n in range(int(RATE * seconds)):
        value = ring[n % period]
        ring[n % period] = 0.996 * 0.5 * (value + ring[(n + 1) % period])
        out.append(value)
    return out


def mix(*parts):
    """Lay parts over each other, each given as (start seconds, samples)."""
    length = max(int(start * RATE) + len(samples) for start, samples in parts)
    out = [0.0] * length
    for start, samples in parts:
        offset = int(start * RATE)
        for i, value in enumerate(samples):
            out[offset + i] += value
    return out


def fade_out(samples, seconds=0.05):
    tail = int(RATE * seconds)
    for i in range(tail):
        samples[-tail + i] *= 1 - i / tail
    return samples


SOUNDS = {
    "chime": lambda: mix((0, bell(1318.5, 0.9, 6)), (0.12, bell(1760.0, 0.9, 6))),
    "ping": lambda: bell(1568.0, 0.7, 7, partials=((1.0, 1.0), (2.0, 0.08), (3.01, 0.04))),
    "droplet": lambda: mix((0, glide(650, 1500, 0.25, 22)), (0.11, glide(900, 2000, 0.2, 30))),
    "comlink": lambda: mix(
        (0, beep(1760, 0.07, vibrato=0.01)),
        (0.09, beep(2093, 0.07, vibrato=0.01)),
        (0.18, beep(2637, 0.1, vibrato=0.01)),
    ),
    "pluck": lambda: mix((0, pluck(784.0, 0.8, 1)), (0.1, pluck(1174.7, 0.8, 2))),
}


def write(samples, path):
    peak = max(abs(value) for value in samples) or 1.0
    # Normalise to about -2 dBFS, close to Element's own message sound.
    scale = 0.8 / peak
    samples = fade_out(list(samples) + silence(0.05))
    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as handle:
        wav_path = handle.name
    try:
        with wave.open(wav_path, "wb") as out:
            out.setnchannels(1)
            out.setsampwidth(2)
            out.setframerate(RATE)
            out.writeframes(b"".join(struct.pack("<h", int(value * scale * 32767)) for value in samples))
        subprocess.run(
            ["ffmpeg", "-loglevel", "error", "-y", "-i", wav_path, "-codec:a", "libmp3lame", "-b:a", "96k",
             "-map_metadata", "-1", "-fflags", "+bitexact", path],
            check=True,
        )
    finally:
        os.remove(wav_path)


def main():
    if len(sys.argv) != 2:
        print(__doc__)
        sys.exit(1)
    folder = sys.argv[1]
    os.makedirs(folder, exist_ok=True)
    for sound_id, make in SOUNDS.items():
        write(make(), os.path.join(folder, "notification-" + sound_id + ".mp3"))


if __name__ == "__main__":
    main()
