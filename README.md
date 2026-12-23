# MuseDesk (pt-BR fork)

A Brazilian Portuguese fork of [MuseDesk](https://github.com/Uki1206/muse-desk), the desktop multi-account manager for Muse AI originally created by [Uki1206](https://github.com/Uki1206). Full credit for the original project goes to the upstream author; this fork is maintained independently by MURIEL Nunes ([@mn2325405-ui](https://github.com/mn2325405-ui)).

## What this fork changes

- **Full pt-BR localization** — menus, buttons, notices, settings and the texts the app sends to Muse.
- **Black and red theme** by default (switchable in Settings).
- **Windows installer + auto-update** — releases are built and published via GitHub Actions; the installed app updates itself from this repository's releases.
- **Official endpoint only** — third-party presets from upstream were removed; only `https://muse.ai` remains.
- Accounts and settings live in a fixed Windows folder, so updating (or switching between portable and installer builds) never loses logins.

Everything else — isolated accounts, fast switching (Ctrl+1~9), split view with two accounts, Skill/MCP sync across accounts — comes from upstream MuseDesk.

## Install

Download the latest Windows installer from [Releases](https://github.com/mn2325405-ui/musedesk-muri/releases). The installed build checks for updates on launch and installs them on close (can be disabled in Settings).

## Portuguese documentation

See [README-MURIEL.md](README-MURIEL.md) for the full pt-BR documentation.

## License

MIT — see [LICENSE](LICENSE). Original copyright: Uki1206; pt-BR localization and fork modifications: MURIEL.
