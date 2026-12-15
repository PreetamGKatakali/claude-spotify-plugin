# Spotify for Claude Code

Spotify controls above the Claude Code prompt, a heart for Liked Songs, `/suggest-songs`, where Claude reads what you are working on, picks music for it, and plays, queues or saves the picks, `/spotify-playlists` to play one of your own playlists, and `/spotify-search` and `/spotify-artist` to find songs and play or queue them.

```
♫ Night Drive · The Static Hours   ━━━━━━──────────  1:12 / 4:31        b: ⏮  p: ⏸  n: ⏭  l: ♥
```

## Install

```
/plugin install spotify --marketplace PreetamGKatakali/claude-spotify-plugin
```

On Claude Code 2.1.275 or later. Or from a shell: `claude plugin marketplace add PreetamGKatakali/claude-spotify-plugin`, then `claude plugin install spotify@claude-spotify`.

## Requirements

macOS, Windows or Linux. How the bar reaches Spotify depends on the system:

| | The bar | Needs |
| --- | --- | --- |
| **macOS** | The Spotify desktop app, through its AppleScript dictionary | Nothing else: no login, no Premium |
| **Linux** | The Spotify desktop app, through MPRIS with [`playerctl`](https://github.com/altdesktop/playerctl) | `playerctl` installed; no login, no Premium |
| **Linux without playerctl, Windows, WSL** | Spotify's Web API: whatever plays on any of your devices | The login below; ⏮ ⏯ ⏭ need Premium |

- On macOS, the first time, macOS asks whether your terminal may control Spotify. If you said no, or were never asked, the bar shows **Open settings**: turn on Spotify under your terminal app in System Settings › Privacy & Security › Automation, then press **Retry**.
- The login catches Spotify's redirect with `python3` on macOS and Linux and with Windows PowerShell on Windows. Without them, it still works: paste the address the browser lands on (see below).
- Windows and Linux support is new and has been tested only with scripted answers, not yet on a real Windows or Linux machine. Reports are welcome.

## Commands

| Command | What it does |
| --- | --- |
| `/suggest-songs [mood]` | Claude picks 8 songs for the task at hand, or for the mood you name (`/suggest-songs upbeat, no lyrics`). The list shows as a card. Logged in: **▶** beside each song, **▶ Play all**, **+ Queue all**, **Save as playlist** and **Reroll**. Logged out: **Find #1 in Spotify** and **Reroll**. |
| `/spotify-playlists [word]` | Lists your Spotify playlists (the ones you own or follow) as a card, with **▶** beside each to play it, and **Refresh**. A word narrows the list by name (`/spotify-playlists focus`). Needs the login. |
| `/spotify-search <words>` | Searches Spotify for songs (`/spotify-search tum hi ho`) and shows up to 10 as a card: **▶** plays one, **+** adds it to your queue, then **▶ Play all** and **+ Queue all**. Needs the login. |
| `/spotify-artist [name]` | The same card with up to 20 songs by one artist (`/spotify-artist Arijit Singh`), plus **▶ Play** *artist*. With no name, it uses the artist of the song playing. Needs the login. |
| `/spotify-login [client-id]` | Logs in to Spotify for the heart, playing picks, your playlists and search (see below). |
| `/spotify-logout` | Logs out and removes the token from this computer. |
| `/spotify` | Hides the bar and shows the track in the status line instead; run it again to bring the bar back. |
| `/spotify-off` | Turns the bar off and stops checking Spotify. Stays off in new sessions. |
| `/spotify-on` | Turns it back on. |

Click the bar's buttons, or press `ctrl+x tab` to focus the bar and use the keys shown beside each button: `b` previous, `p` play/pause, `n` next, `l` like.

## Spotify login (for the heart, playing picks, your playlists and search)

The controls need no login. The heart, playing, queueing or saving `/suggest-songs` picks, `/spotify-playlists`, `/spotify-search` and `/spotify-artist` use the Spotify Web API, which needs a free Spotify developer app; Spotify requires its owner to have Premium.

1. Open https://developer.spotify.com/dashboard and click **Create app**. If you already have a Spotify app, you can add the Redirect URI below to it instead of making another.
2. Any name and description. Redirect URI: `http://127.0.0.1:8974/callback`, exactly. Tick **Web API** if asked. Save.
3. Copy the app's **Client ID** and run `/spotify-login <client-id>` in Claude Code.
4. Approve in the browser tab that opens. The tab says **Connected to Claude Code**, and the bar's ♡ starts working.

If no browser opens, the command shows the link to open yourself. If the tab then says it can't connect to `127.0.0.1` (no `python3`, a firewall, WSL), copy the address from the browser's address bar and run `/spotify-login <that address>`: it carries the same code.

How it works: the login is Spotify's Authorization Code flow with PKCE, so there is no client secret. A small helper (a few lines of `python3`, or of PowerShell on Windows) listens on `127.0.0.1:8974` for up to 5 minutes to catch Spotify's redirect, then exits. The refresh token is kept in your system's store for secrets (below), never as plain text in a file; the access token stays in memory. Spotify ends a login 6 months after you approve it; a message then asks you to run `/spotify-login` again.

Scopes asked for: `user-library-read` and `user-library-modify` (the heart), `user-read-playback-state`, `user-modify-playback-state` and `playlist-modify-private`, for playing, queueing and saving `/suggest-songs` picks; and `playlist-read-private`, for `/spotify-playlists`. A login from before `/spotify-playlists` lacks that last one: the command then asks you to run `/spotify-login` once more.

## How `/suggest-songs` reads your session

It first asks a fork of the current conversation, which sees the whole session. Where there is none to fork (a fresh session, just after `/clear`), it sends the newest 30 messages of the session, each cut to 300 characters, to Claude Haiku instead. Without a session or a mood, it asks you for one. Nothing leaves your machine except to the model your Claude Code already uses.

The picks are the model's suggestions: a song may not be on Spotify under exactly that name.

## Playing the picks

Each pick is looked up with one Spotify search (title and artist, in your computer's region as Spotify's `market`), and only a result whose title and one of whose artists match is used. A pick with no such result shows **not on Spotify** on the card and is skipped, so a half-remembered song is never swapped for a different one. Lookups are kept for the session.

- **▶ / Play all** replace what is playing (Premium). Spotify plays on the device in use, else this computer's app; with no device at all, the Spotify app is opened in the background and given up to 10 seconds to appear.
- **+ Queue all** adds the songs after the current one, in order.
- **Save as playlist** creates a private playlist named after the mood ("Sad, slow, reflective focus") in your library.

Progress and results show as one line by the prompt.

## Your playlists

`/spotify-playlists` reads up to 200 of your playlists (four pages of 50) and shows the first 25; name a word to find one further down. **▶** starts that playlist from its first song on the same device as the picks (Premium). The list is shown to you only: your playlist names are not sent to the model. Liked Songs is not in the list: Spotify keeps it apart from playlists.

## Searching songs and artists

`/spotify-search` sends your words to Spotify's search as they are, so Spotify's own filters work too (`/spotify-search year:1990 genre:rock`); it shows the 10 songs Spotify ranks first, the most one search returns since February 2026. `/spotify-artist` first finds the artist (the one named exactly, else Spotify's first answer), then runs two song searches with Spotify's `artist:` filter and keeps only songs that list that artist, each title once. Spotify removed its "artist's top tracks" endpoint for apps like this one in February 2026, so this list is search order, not popularity. **▶ Play** *artist* asks Spotify to play the artist and leaves the choice of songs to Spotify. Like the playlists, these cards are shown to you only; the results are not sent to the model.

While you type `/spotify-search` or `/spotify-artist` (logged in), up to 5 songs or artists Spotify finds for the words so far appear under the prompt, once you pause typing for about a third of a second; the same words again are answered from memory, a search cut short by your next key is simply dropped, and only when Spotify says too many requests (429) do suggestions rest for a minute. Taking one fills in the rest: `tum hi` becomes `Tum Hi Ho Arijit Singh`. When an earlier word differs (`thu hi`), the whole line is rewritten to the song you took.

## What Claude sees, and what it can do

Claude only suggests. Nothing plays until you press a button or a key: the model has no tool that controls Spotify, and the plugin registers none.

- `/suggest-songs` sends the model your session (or the newest messages of it) and the mood you typed, never anything from Spotify. Its card of picks is the model's own answer, so the model reads it too, and you can talk about the picks.
- `/spotify-playlists`, `/spotify-search` and `/spotify-artist` are shown to you alone: your playlist names, searches and results are not sent to the model.
- The bar's track, and the status line's, are drawn for you and are not sent to the model.

## Privacy and your data

The plugin has no server and no analytics. It talks to Spotify's own hosts (`accounts.spotify.com` for the login, `api.spotify.com` for everything else) and, on macOS and Linux, to the Spotify app on your computer.

| What | Where it is kept |
| --- | --- |
| Your Spotify refresh token | macOS: your login Keychain, service `claude-code-spotify`. Windows: encrypted for your Windows account (DPAPI); Claude Code's store for the plugin keeps only the ciphertext. Linux: your keyring through `secret-tool` (service `claude-code-spotify`); with no keyring, in memory only, so the login lasts until the session ends |
| The access token | In memory, for the session |
| Your app's Client ID (not a secret) | Claude Code's store for the plugin |
| The track playing, and songs looked up for `/suggest-songs` picks | Claude Code's state for this session |
| Suggestions while typing | In memory, until Claude Code reloads the plugin |
| Whether the bar is off | Claude Code's store for the plugin |

The plugin writes no files of its own.

## Disconnecting

Run `/spotify-logout`: it removes the token from this computer and the plugin stops calling the Web API. To remove the app's access on Spotify's side too, open your Spotify account page and remove the app under **Manage apps**. `/spotify-off` stops the bar from reading the Spotify app.

## Spotify's terms

You log in through your own Spotify developer app, so its use falls under Spotify's [Developer Terms](https://developer.spotify.com/terms) and [Developer Policy](https://developer.spotify.com/policy); please read them. The Developer Policy taking effect on 7 January 2027 restricts AI agents and assistants (section III.3). This plugin is built so that Claude only suggests songs, you choose what plays, and no Spotify content is sent to the model, but whether that is enough is for you and Spotify to judge.

This is an independent project. It is not affiliated with, endorsed by or sponsored by Spotify. Spotify is a trademark of Spotify AB.

## Develop

```
plugins/spotify/
├── .claude-plugin/plugin.json   manifest
├── hooks/
│   ├── hooks.json               names the hooks module
│   └── register.ts              entry point: wires the parts below together
├── src/
│   ├── state.ts                 session state; the only file that reads or writes it
│   ├── commands.ts              every slash command
│   ├── platform/
│   │   ├── os.ts                which system the session runs on
│   │   ├── open.ts              opening a link or the Spotify app (open, rundll32, xdg-open)
│   │   └── powershell.ts        running a Windows PowerShell script safely
│   ├── player/
│   │   ├── backend.ts           which way the bar reads Spotify on this system
│   │   ├── applescript.ts       macOS: the Spotify app by AppleScript
│   │   ├── playerctl.ts         Linux: the Spotify app by MPRIS
│   │   ├── webplayer.ts         elsewhere: the Web API's player
│   │   ├── controller.ts        polling, controls, hide/off switches, status line
│   │   └── likes.ts             the heart: liked state per track, toggling it
│   ├── spotify/                 the Web API
│   │   ├── auth.ts              login (PKCE), token refresh, logout
│   │   ├── callback.ts          the one-shot 127.0.0.1:8974 redirect catcher, or a pasted address
│   │   ├── secrets.ts           the refresh token in Keychain, DPAPI or the keyring
│   │   ├── pkce.ts              verifier, challenge, encoding
│   │   ├── api.ts               authorized calls, retry after refresh, errors in words
│   │   ├── library.ts           Liked Songs (/me/library)
│   │   ├── search.ts            search songs and artists; a pick's strict title + artist match
│   │   ├── playback.ts          devices, play tracks or a playlist, queue
│   │   └── playlists.ts         save as a private playlist; list yours
│   ├── playlists/
│   │   └── list.ts              /spotify-playlists: list → text → card, and its ▶
│   ├── songs/
│   │   ├── list.ts              /spotify-search, /spotify-artist: songs → text → card, its buttons
│   │   └── typeahead.ts         suggestions under the prompt while either is typed
│   ├── suggest/
│   │   ├── prompts.ts           what the model is asked
│   │   ├── pick-songs.ts        fork first, Haiku over recent rows as fallback
│   │   ├── card.ts              reply → card → text and back
│   │   └── play-picks.ts        the card's buttons: look up, then play, queue or save
│   └── ui/
│       ├── band.tsx             the bar above the prompt
│       ├── card.tsx             the /suggest-songs card in the transcript
│       ├── playlists.tsx        the /spotify-playlists card
│       └── songs.tsx            the /spotify-search and /spotify-artist card
├── tests/                       claude plugin test
└── types/index.d.ts             the state contract
```

From the repository root, `scripts/check.sh` validates the plugin and runs its tests.

Read and write session state only through `src/state.ts`: the engine finds a module's state by scanning for reads and writes on values declared in the same file, and refuses a module that reads one declared elsewhere.
