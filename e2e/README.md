# System tests

`claude plugin test` checks the plugin's logic with every program's answer scripted. These tests run the plugin's own code for each operating system against that system's real programs instead:

- the login helper (`python3`, or PowerShell on Windows), with this script acting as the browser: an old link, a stray request, Spotify's redirect, a cancelled login;
- the pasted-address fallback, when the helper can't run;
- the refresh token saved, read back and removed: Keychain, DPAPI, or the keyring through `secret-tool`;
- the region used for search;
- on Linux, `playerctl` reading and controlling a stand-in for the Spotify app (`mpris-spotify.py`, made-up values on Spotify's MPRIS name).

Nothing here talks to Spotify. GitHub Actions runs them on Windows, Linux and macOS (`.github/workflows/systems.yml`). To run them yourself (Node 20 or later):

```
npx esbuild e2e/harness.ts --bundle --platform=node --format=esm --alias:claude-code=./e2e/claude-code-stub.ts --outfile=e2e/out/harness.mjs
E2E_SETUP=local node e2e/out/harness.mjs
```

`E2E_SETUP=local` leaves your own saved Spotify login alone; `ci` is for a throwaway machine; on Linux, `bare` expects none of the optional programs and `full` expects all of them, inside `dbus-run-session -- sh e2e/linux-session.sh`.
