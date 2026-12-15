#!/usr/bin/env python3
# Copyright 2026 Holonet contributors
#
# SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
# Please see LICENSE files in the repository root for full details.

"""
Holonet sound clipper: turns a YouTube link into a short audio clip for the soundboard.

Holonet's `/sound add NAME YOUTUBE-LINK` posts here. This service checks that the caller is a member of
our homeserver (with a Matrix OpenID token, the same way lk-jwt-service does for calls), downloads only
the requested seconds of audio with yt-dlp and ffmpeg, and returns them as an Ogg Opus file. Holonet then
uploads that file to the homeserver like any other sound.

Only the Python standard library is used. yt-dlp and ffmpeg must be installed on the machine (see README.md).

Settings, from the environment:
    CLIPPER_BIND            host:port to listen on (default 127.0.0.1:8090; keep it local, behind the HTTPS proxy)
    CLIPPER_SERVER_NAME     Matrix server name whose members may use it (default trevors.cloud)
    CLIPPER_HOMESERVER_URL  where to check OpenID tokens (default https://matrix.trevors.cloud)
    CLIPPER_ALLOWED_ORIGINS comma-separated browser origins allowed to call it (default *)
    CLIPPER_YT_DLP          path to yt-dlp (default: found on PATH)
"""

import json
import os
import re
import shutil
import subprocess
import tempfile
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

MAX_SECONDS = 15
MAX_BYTES = 2 * 1024 * 1024
MAX_REQUEST_BYTES = 8 * 1024
DOWNLOAD_TIMEOUT = 90
CLIPS_PER_USER_PER_MINUTE = 6

YOUTUBE_HOSTS = {"youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com", "youtu.be"}
VIDEO_ID = re.compile(r"^[A-Za-z0-9_-]{11}$")


def youtube_video_id(link):
    """Returns the 11-character video id of a YouTube link, or None if it isn't one."""
    try:
        url = urllib.parse.urlsplit(link.strip())
    except ValueError:
        return None
    if url.scheme != "https" or (url.hostname or "").lower() not in YOUTUBE_HOSTS:
        return None
    host = url.hostname.lower()
    if host == "youtu.be":
        candidate = url.path.lstrip("/").split("/")[0]
    elif url.path == "/watch":
        candidate = (urllib.parse.parse_qs(url.query).get("v") or [""])[0]
    else:
        parts = url.path.strip("/").split("/")
        candidate = parts[1] if len(parts) >= 2 and parts[0] in ("shorts", "live", "embed") else ""
    return candidate if VIDEO_ID.match(candidate) else None


def check_clip(start, seconds):
    """Validates the clip's start and length (in seconds). Returns them as floats or raises ValueError."""
    start = float(start)
    seconds = float(seconds)
    if not (0 <= start < 24 * 3600):
        raise ValueError("start out of range")
    if not (0 < seconds <= MAX_SECONDS):
        raise ValueError("length out of range")
    return start, seconds


def verify_openid(token, server_name, homeserver_url):
    """Asks the homeserver who an OpenID token belongs to. Returns the user id if they're on server_name."""
    if not isinstance(token, str) or not token or len(token) > 512:
        return None
    query = urllib.parse.urlencode({"access_token": token})
    url = f"{homeserver_url.rstrip('/')}/_matrix/federation/v1/openid/userinfo?{query}"
    try:
        with urllib.request.urlopen(url, timeout=10) as response:
            user_id = json.load(response).get("sub")
    except (urllib.error.URLError, ValueError, OSError):
        return None
    if isinstance(user_id, str) and user_id.startswith("@") and user_id.endswith(":" + server_name):
        return user_id
    return None


def make_clip(yt_dlp, video_id, start, seconds):
    """Downloads [start, start + seconds) of the video's audio as Ogg Opus. Returns the bytes."""
    with tempfile.TemporaryDirectory(prefix="holonet-clip-") as work:
        output = os.path.join(work, "clip.%(ext)s")
        command = [
            yt_dlp,
            "--no-playlist",
            "--no-config",
            "--quiet",
            "--no-warnings",
            "--format",
            "bestaudio/best",
            "--download-sections",
            f"*{start}-{start + seconds}",
            "--extract-audio",
            "--audio-format",
            "opus",
            "--postprocessor-args",
            "ExtractAudio:-ac 1 -b:a 64k",
            "--output",
            output,
            "--",
            f"https://www.youtube.com/watch?v={video_id}",
        ]
        subprocess.run(command, check=True, timeout=DOWNLOAD_TIMEOUT, capture_output=True)
        clips = [name for name in os.listdir(work) if name.startswith("clip.")]
        if not clips:
            raise RuntimeError("yt-dlp produced no file")
        with open(os.path.join(work, clips[0]), "rb") as clip:
            return clip.read(MAX_BYTES + 1)


class RateLimiter:
    """Allows each user a few clips a minute, so the service can't be used to hammer YouTube."""

    def __init__(self, per_minute):
        self.per_minute = per_minute
        self.recent = {}
        self.lock = threading.Lock()

    def allow(self, user_id):
        now = time.monotonic()
        with self.lock:
            times = [t for t in self.recent.get(user_id, []) if now - t < 60]
            if len(times) >= self.per_minute:
                self.recent[user_id] = times
                return False
            times.append(now)
            self.recent[user_id] = times
            return True


class ClipperHandler(BaseHTTPRequestHandler):
    server_version = "HolonetSoundClipper/1"
    settings = {}
    limiter = RateLimiter(CLIPS_PER_USER_PER_MINUTE)
    two_at_once = threading.Semaphore(2)

    def cors_headers(self):
        allowed = self.settings["allowed_origins"]
        origin = self.headers.get("Origin")
        if "*" in allowed:
            self.send_header("Access-Control-Allow-Origin", "*")
        elif origin in allowed:
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")

    def send_error_json(self, status, error):
        body = json.dumps({"error": error}).encode()
        self.send_response(status)
        self.cors_headers()
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        self.send_response(204)
        self.cors_headers()
        self.send_header("Access-Control-Allow-Methods", "POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Max-Age", "86400")
        self.end_headers()

    def do_POST(self):
        if self.path.rstrip("/") not in ("", "/clip"):
            return self.send_error_json(404, "not_found")
        length = int(self.headers.get("Content-Length") or 0)
        if not 0 < length <= MAX_REQUEST_BYTES:
            return self.send_error_json(400, "bad_request")
        try:
            request = json.loads(self.rfile.read(length))
            video_id = youtube_video_id(request["url"])
            start, seconds = check_clip(request.get("start", 0), request.get("seconds", 10))
            token = request["openid_token"]
        except (ValueError, KeyError, TypeError):
            return self.send_error_json(400, "bad_request")
        if not video_id:
            return self.send_error_json(400, "not_youtube")

        user_id = verify_openid(token, self.settings["server_name"], self.settings["homeserver_url"])
        if not user_id:
            return self.send_error_json(403, "forbidden")
        if not self.limiter.allow(user_id):
            return self.send_error_json(429, "slow_down")

        with self.two_at_once:
            try:
                audio = make_clip(self.settings["yt_dlp"], video_id, start, seconds)
            except (subprocess.SubprocessError, RuntimeError, OSError) as error:
                self.log_message("clip of %s for %s failed: %s", video_id, user_id, error)
                return self.send_error_json(502, "download_failed")
        if len(audio) > MAX_BYTES:
            return self.send_error_json(413, "too_large")

        self.log_message("clipped %s (%ss from %ss) for %s", video_id, seconds, start, user_id)
        self.send_response(200)
        self.cors_headers()
        self.send_header("Content-Type", "audio/ogg")
        self.send_header("Content-Length", str(len(audio)))
        self.end_headers()
        self.wfile.write(audio)


def main():
    host, _, port = os.environ.get("CLIPPER_BIND", "127.0.0.1:8090").rpartition(":")
    yt_dlp = os.environ.get("CLIPPER_YT_DLP") or shutil.which("yt-dlp")
    if not yt_dlp or not shutil.which("ffmpeg"):
        raise SystemExit("yt-dlp and ffmpeg must be installed (see README.md)")
    ClipperHandler.settings = {
        "server_name": os.environ.get("CLIPPER_SERVER_NAME", "trevors.cloud"),
        "homeserver_url": os.environ.get("CLIPPER_HOMESERVER_URL", "https://matrix.trevors.cloud"),
        "allowed_origins": {o.strip() for o in os.environ.get("CLIPPER_ALLOWED_ORIGINS", "*").split(",") if o.strip()},
        "yt_dlp": yt_dlp,
    }
    server = ThreadingHTTPServer((host or "127.0.0.1", int(port)), ClipperHandler)
    print(f"Holonet sound clipper listening on {host}:{port}", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
