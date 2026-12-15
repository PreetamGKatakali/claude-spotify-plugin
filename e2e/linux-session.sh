#!/bin/sh
# Linux "full": inside a D-Bus session (dbus-run-session), unlock a keyring for secret-tool,
# then run the system tests.
set -e
printf 'e2e-keyring' | gnome-keyring-daemon --unlock --replace --daemonize --components=secrets >/dev/null
exec node e2e/out/harness.mjs
