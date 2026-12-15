# claude-spotify

Your music, inside Claude Code. A Claude Code plugin that puts Spotify controls above the prompt, lets Claude pick songs for the task you're working on, and finds and plays any song, artist or playlist without leaving the terminal.

[![Watch the 49-second demo](assets/demo-poster.png)](assets/claude-spotify-demo.mp4)

*Watch the [49-second demo](assets/claude-spotify-demo.mp4). Song and artist names in it are fictional.*

```
♫ Night Drive · The Static Hours   ━━━━━━──────────  1:12 / 4:31        b: ⏮  p: ⏸  n: ⏭  l: ♥
```

## What you get

- **Controls above the prompt**: the track playing, its progress, ⏮ ⏯ ⏭ and a ♡ for Liked Songs. Click them, or press `ctrl+x tab` and use `b` `p` `n` `l`.
- **`/suggest-songs [mood]`**: Claude reads what you're working on and suggests 8 songs for it, with a reason for each. ▶ one, **Play all**, **Queue all** or **Save as playlist**.
- **`/spotify-search <words>`**: songs as a card to play or queue, with suggestions as you type, typos fixed.
- **`/spotify-artist [name]`**: an artist's songs, or those of the artist playing now.
- **`/spotify-playlists [word]`**: your playlists, ▶ to start one.
- **`/spotify`**, **`/spotify-on`**, **`/spotify-off`**: fold the bar into the status line, or turn it off.

## Requirements

- **macOS, Windows or Linux.** On macOS (and on Linux with `playerctl`), the bar talks to the Spotify desktop app and needs nothing else. On Windows, it reads Spotify through the login below, and its controls need Premium. [Details per system](plugins/spotify/README.md#requirements).
- For the heart, playing from Claude Code, search and playlists: Spotify Premium and a free Spotify developer app of your own (two minutes, below).

Windows and Linux support is new and so far tested only with scripted answers, not on real Windows or Linux machines. Reports are welcome.

## Install

In Claude Code (2.1.275 or later):

```
/plugin install spotify --marketplace PreetamGKatakali/claude-spotify-plugin
```

Or from a shell:

```
claude plugin marketplace add PreetamGKatakali/claude-spotify-plugin
claude plugin install spotify@claude-spotify
```

Then run `/reload-plugins`, or start a new session. The bar appears above the prompt; on macOS, the first time, macOS asks whether your terminal may control Spotify.

## Connect your Spotify account

1. Open the [Spotify developer dashboard](https://developer.spotify.com/dashboard) and click **Create app**.
2. Any name and description. Redirect URI: `http://127.0.0.1:8974/callback`, exactly. Tick **Web API** if asked. Save.
3. Copy the app's **Client ID** and run `/spotify-login <client-id>` in Claude Code, then approve in the browser.

The login uses PKCE, so there is no client secret; the token stays on your computer, in the Keychain on macOS, encrypted for your account on Windows, or in the keyring on Linux. Details, every command and what each button does: [the plugin's README](plugins/spotify/README.md).

## Privacy

No server, no analytics. The plugin talks only to Spotify (`accounts.spotify.com`, `api.spotify.com`) and the Spotify app on your computer. Claude only suggests songs and never controls playback itself; your playlists, searches and what you're playing are not sent to the model. `/spotify-logout` disconnects and removes the token. More in [What Claude sees](plugins/spotify/README.md#what-claude-sees-and-what-it-can-do) and [Privacy and your data](plugins/spotify/README.md#privacy-and-your-data).

## Develop

The plugin is TypeScript, loaded by Claude Code as it is (no build step). To work on it, clone this repository and install from the folder:

```
git clone https://github.com/PreetamGKatakali/claude-spotify-plugin.git
claude plugin marketplace add ./claude-spotify-plugin
claude plugin install spotify@claude-spotify
```

After an edit, `/reload-plugins` picks it up. `scripts/check.sh` validates the marketplace and the plugin and runs the tests (`claude plugin test`). [`e2e/`](e2e/README.md) runs the plugin's code for each system against that system's real programs, on Windows, Linux and macOS through GitHub Actions.

## License and trademarks

[MIT](LICENSE). An independent project, not affiliated with, endorsed by or sponsored by Spotify or Anthropic. Spotify is a trademark of Spotify AB. Use of the Spotify Web API through your own developer app is subject to Spotify's [Developer Terms](https://developer.spotify.com/terms) and [Developer Policy](https://developer.spotify.com/policy).
