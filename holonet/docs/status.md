# Status (as of 2026-12-15)

Keep this page current: update it in the same PR as any change that ships, releases or abandons something.

## Released

Latest release: **v2.38.0** (2026-12-15), from `205b616`. Based on Element 1.12.36. It has the Holocord layout as the
main app, the soundboard panel and YouTube sound support (needs the clipper service). Full history in
[../CHANGELOG.md](../CHANGELOG.md).

## Merged into `holonet`, not yet released

PRs 13–17 (see the changelog's "Unreleased" section): everyone can add sounds, phone icon on Join, calls start mic on /
camera off, one shared soundboard room, one-step sign-in. Next release needs the security review from `205b616`.

After that release, the owner needs to open the soundboard panel and click **Set up the soundboard** to create
`#soundboard:trevors.cloud`.

## Waiting on server work

| Item            | What's needed                                                                                                                    |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| YouTube sounds  | Deploy `holonet/server/sound-clipper` on the Mac Studio, route it, then set `holonet_sound_clipper_url` in `holonet/config.json` |
| Voice rooms     | Run `/voiceroom on` in the chosen rooms (Imperial Ruling Council, Outlander Club, The Executor)                                  |
| Web app hosting | Serve the `holonet-webapp` tarball over HTTPS (e.g. `holonet.trevors.cloud`)                                                     |
| Presence        | Confirm `presence: enabled: true` on Synapse, or member groups/badges show everyone offline                                      |

## Open branches (not merged)

| Branch                          | What                                                                                                                                                                                                                                                                                                                             | State                                                                                                         |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `claude/project-thread-ykzfab`  | Mac Studio voice backend files (`holonet/server/matrixrtc/mac-studio/`) and the runbook's missing `.env.example`                                                                                                                                                                                                                 | Matches what is running; not yet PR'd/merged                                                                  |
| `claude/project-thread-kheqqh`  | Achievements: a server bot (`holonet/server/achievements-bot`, Node 22) counts GIFs sent and writes per-user state in a shared achievements room; app shows a Settings → Achievements tab, unlock toasts and profile badges. First set: GIFs sent 5/20/100/500 (Bronze/Silver/Gold/Holo). Config key `holonet_achievements_room` | Built, not merged; bot not deployed. Branched before the layout merge, so it needs updating against `holonet` |
| `holocord`                      | Old Holocord test app                                                                                                                                                                                                                                                                                                            | Obsolete; don't use                                                                                           |
| `codex/gpttest`                 | A test file from tpz84 checking write access                                                                                                                                                                                                                                                                                     | Can be deleted                                                                                                |
| other `claude/project-thread-*` | Branches of merged PRs                                                                                                                                                                                                                                                                                                           | Safe to delete                                                                                                |

## Known limitations

- Windows x64 only; no macOS/Linux desktop builds, installer not code-signed.
- Soundboard "only admins replace/remove" is enforced by the app, not by Synapse.
- Mute/deafen and soundboard playback can't be tested automatically (no LiveKit in CI).
- No upstream Element merge has been done since the fork (Element 1.12.36).
- Holonet strings are English only.

## Ideas mentioned but not started

- Self-hosting a Gitea mirror / Windows build runner (GitHub stays the primary).
- Achievements for call minutes.
