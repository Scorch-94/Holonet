# Sound clipper (YouTube links for `/sound add`)

A small service that lets members add soundboard sounds from YouTube:

```
/sound add cackle https://www.youtube.com/watch?v=9FLRHejWAo8
/sound add cackle https://www.youtube.com/watch?v=9FLRHejWAo8 1:23 5    # start at 1:23, 5 seconds long
```

Without a start time, the link's own time is used (YouTube's Share > "Start at", which adds `?t=83`). Clips are
10 seconds unless a length is given, and never longer than 15.

## Why a service

A YouTube link is a web page, not an audio file, and browsers can't download YouTube audio themselves. So Holonet
asks this service, which runs on the Mac Studio, to cut the clip. Holonet then uploads the clip to trevors.cloud
like any other sound. After that, YouTube isn't involved: playing a sound only uses the uploaded file.

## What it does, for the release security review

- **Network calls**: it fetches from YouTube (through `yt-dlp`), and checks each caller's token with the
  homeserver (`/_matrix/federation/v1/openid/userinfo`). Nothing else.
- **Who can use it**: only accounts on `trevors.cloud`. Holonet sends a short-lived Matrix OpenID token
  (`getOpenIdToken`), the same way calls authenticate with lk-jwt-service. The member's access token is never sent.
- **What it fetches**: only YouTube video ids. Holonet's link is reduced to an 11-character id and the service
  builds the YouTube URL itself, so it can't be used to fetch other sites.
- **Limits**: 15 seconds and 2 MB per clip, 6 clips per member per minute, 2 clips at a time, 90 second timeout.
- **Dependencies**: Python's standard library only. `yt-dlp`, `ffmpeg` and `deno` (yt-dlp needs a JavaScript
  runtime for YouTube) are installed on the Mac with Homebrew, not added to the app.
- **In the app**: `apps/web/src/holonet/sounds.ts` calls the service only for YouTube links, and only when
  `holonet_sound_clipper_url` is set in config.json.

## Set up on the Mac Studio

1. Install the tools: `brew install yt-dlp ffmpeg deno`. Keep yt-dlp current (`brew upgrade yt-dlp`), since
   YouTube changes often break older versions.
2. Copy this folder to `/opt/holonet/sound-clipper/`.
3. Check that the token check works. Synapse must serve the `openid` resource on the listener in
   `CLIPPER_HOMESERVER_URL`. This should answer `{"errcode":"M_UNKNOWN_TOKEN",...}`, not a 404:
   `curl https://matrix.trevors.cloud/_matrix/federation/v1/openid/userinfo?access_token=x`.
   If it 404s, add `openid` to that listener's `resources: names:` in homeserver.yaml, or point
   `CLIPPER_HOMESERVER_URL` at a local listener that has it (for example `http://127.0.0.1:8008`).
4. Start it:
   ```sh
   cp cloud.trevors.holonet.sound-clipper.plist ~/Library/LaunchAgents/
   launchctl load ~/Library/LaunchAgents/cloud.trevors.holonet.sound-clipper.plist
   ```
5. Route HTTPS to it through the Mac's existing proxy. With Caddy, inside the `rtc.trevors.cloud` block:
   ```
   handle_path /holonet/sound-clip* {
       reverse_proxy 127.0.0.1:8090
   }
   ```
6. Turn it on in Holonet's `holonet/config.json`:
   `"holonet_sound_clipper_url": "https://rtc.trevors.cloud/holonet/sound-clip"`.

Until step 6, YouTube links are refused with "YouTube links aren't set up on this server yet".

## Settings

| Variable                  | Default                        | Meaning                                       |
| ------------------------- | ------------------------------ | --------------------------------------------- |
| `CLIPPER_BIND`            | `127.0.0.1:8090`               | Where it listens. Keep it local.              |
| `CLIPPER_SERVER_NAME`     | `trevors.cloud`                | Whose members may use it.                     |
| `CLIPPER_HOMESERVER_URL`  | `https://matrix.trevors.cloud` | Where tokens are checked.                     |
| `CLIPPER_ALLOWED_ORIGINS` | `*`                            | Browser origins allowed, comma-separated.     |
| `CLIPPER_YT_DLP`          | `yt-dlp` on PATH               | Path to yt-dlp.                               |

Tests: `python3 -m unittest test_sound_clipper.py` in this folder.

Downloading from YouTube is against YouTube's terms of service. This is meant for short clips among friends;
use it at your own judgment.
