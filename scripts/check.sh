#!/bin/sh
# Validates the plugin (manifest, hooks module, types) and runs its tests.
set -e
cd "$(dirname "$0")/.."
claude plugin validate .
claude plugin validate plugins/spotify
claude plugin test plugins/spotify
