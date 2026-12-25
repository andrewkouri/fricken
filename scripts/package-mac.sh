#!/bin/sh
# Local development copy only. Distribution builds require separate signing.
set -eu
bun run desktop --bundles app
mkdir -p build
ditto src-tauri/target/release/bundle/macos/Fricken.app build/Fricken.app
codesign --force --sign - --timestamp=none build/Fricken.app
codesign --verify --strict --deep --verbose=2 build/Fricken.app
