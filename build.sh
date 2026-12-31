#!/bin/sh
# Rebuilds the software renderer. Everything else is served as it is.
set -e
cd "$(dirname "$0")/soft"
rustup target add wasm32-unknown-unknown >/dev/null 2>&1 || true
cargo build --release
cp target/wasm32-unknown-unknown/release/soft.wasm ..
