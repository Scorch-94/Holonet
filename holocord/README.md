# Holocord

Holocord is Holonet's spinoff with a compact, chat-first layout. It is built from the `holocord`
branch, which follows `holonet`, so Holonet fixes can be merged into it.

It is a separate app from Holonet, so the two install side by side and never update into each other:

| | Holonet | Holocord |
|---|---|---|
| Name | Holonet | Holocord |
| App ID | `cloud.trevors.holonet` | `cloud.trevors.holocord` |
| Install folder / package | `holonet-desktop` | `holocord-desktop` |
| Link protocol | `holonet://` | `holocord://` |
| Build workflow | `holonet-build.yml` (branch `holonet`) | `holocord-build.yml` (branch `holocord`) |
| Releases | normal releases `v2.N.0`, the repo's "latest release" | pre-releases `holocord-v1.N.0`, plus the rolling `holocord-latest` |
| Update feed | `releases/latest/download/` | `releases/download/holocord-latest/` |

Both use the same server (trevors.cloud), accounts and rooms.

## Files

- `build.json`: desktop app identity (used as `VARIANT_PATH` when packaging).
- `config.json`: web app config: brand, theme, logo, download link and update feed.
- `icon/holocord-icon.svg`: source for the app icon. The PNG and ICO files in `apps/desktop/build/` and
  `apps/web/res/vector-icons/` are rendered from it.

## Merging Holonet changes in

Merge `holonet` into `holocord`. Expect conflicts only in the icon files and `apps/web/res/manifest.json`
(keep Holocord's), and in `holonet/config.json` changes, which should be copied into `holocord/config.json` by hand.
