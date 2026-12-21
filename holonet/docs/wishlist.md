# Holonet feature wishlist

Ideas the owner (Scorch) wants for Holonet, with where each one stands. Nothing here is being built unless its
status says so. The working copy lives in a shared Claude Doc. This file mirrors it so TP and his tools can read it,
and it is updated whenever the doc changes.

Statuses: **New idea** · **Waiting on Scorch** · **Needs server setup** · **Shelved** · **In progress** · **Done**

Last updated: 2026-12-21

## Open and shelved ideas

| Idea                            | Status             | Where it stands                                                                                                                                                                                                                     |
| ------------------------------- | ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Music bot for calls             | Waiting on Scorch  | Plan and TP's build guide are written. Scorch to pick the design (headless DJ client recommended), bot name and avatar, who controls it, and where it runs.                                                                         |
| Built-in achievement system     | Needs server setup | Bot and app code merged in PR 19 (GIFs-sent badges first). The bot account still needs creating, deploying on the Mac Studio and inviting to rooms. Call-minute badges not built.                                                   |
| GIF picker in chat              | Shelved            | Tenor's API shut down on 30 June 2026. KLIPY is the free replacement; an untested draft is on branch `claude/project-thread-hsjxxy`. Needs a free KLIPY key, styling and tests. The GIF achievements depend on people sending GIFs. |
| iOS version outline             | Shelved            | Started 13 Dec (no YouTube downloads), stopped partway.                                                                                                                                                                             |
| Separate room description field | New idea           | The hover bar (PR 44) shows the room topic. A separate description would need its own field in room settings. Not started.                                                                                                          |

## New ideas

| Idea                                           | Status      | Notes                                                                                                                                                                                                                                                                                                                                                                      |
| ---------------------------------------------- | ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Hide "joined the room" messages                | New idea    | Asked 16 Dec. Joins and leaves still show in the timeline. Could follow PR 34, which hides avatar changes behind a "Show avatar changes" setting. Not started.                                                                                                                                                                                                             |
| New desktop notification sound                 | New idea    | Asked 16 Dec. Replace the default message notification sound in the desktop app. Sound not chosen yet. Possibly let each person pick their own custom sound. Not started.                                                                                                                                                                                                  |
| Skip phone notifications while active on PC    | New idea    | Asked 16 Dec. If you're actively using Holonet on your PC, don't send the mobile push notification. Push is decided by the server, so this likely needs Synapse or push rule work. Not started.                                                                                                                                                                            |
| Compact or expanded call in the sidebar        | New idea    | Asked 16 Dec. When a call is docked in the sidebar, choose between the compact view (shared screen plus controls) and the expanded view (participant tiles and full controls). In compact view, leave the empty space under the call window instead of filling it with the room info panel. Not started.                                                                   |
| Emoji button in the expanded sidebar call      | In progress | Asked 16 Dec. The full call window has an emoji (reaction) button, but the expanded sidebar call only shows more options, mic, camera and hang up. Add the emoji button there, and check that the control buttons wrap properly at every window and zoom size. Started 21 Dec: the docked call keeps the emoji and screen share buttons and wraps its controls; in review. |
| Switch between several screen shares in a call | New idea    | Reported 16 Dec. When several people share their screens, clicking to switch to another person's stream sometimes does nothing. Check and fix switching back and forth. Not started.                                                                                                                                                                                       |
