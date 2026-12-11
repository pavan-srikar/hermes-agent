#!/bin/sh
# Install every personal desktop plugin in this folder into Hermes' runtime
# plugin door, as symlinks back to the tracked copies — so the repo stays the
# single source of truth and edits here go live without a second copy to drift.
#
#   sh customizations/install.sh          # link (default)
#   sh customizations/install.sh --copy   # copy instead, for a read-only checkout
#
# Runtime plugins live at <hermes home>/desktop-plugins/<name>/plugin.js.
# The desktop's folder scan skips symlinked *directories* but reads a symlinked
# plugin.js fine, so the link is on the file, never on the folder.
set -eu

repo_dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
hermes_home=${HERMES_HOME:-$HOME/.hermes}
target_root="$hermes_home/desktop-plugins"
mode=${1:-}

mkdir -p "$target_root"

for source in "$repo_dir"/*/plugin.js; do
  [ -f "$source" ] || continue
  name=$(basename "$(dirname "$source")")
  target_dir="$target_root/$name"
  target="$target_dir/plugin.js"

  mkdir -p "$target_dir"
  if [ -L "$target" ] || [ -f "$target" ]; then
    rm -f "$target"
  fi

  if [ "$mode" = "--copy" ]; then
    cp "$source" "$target"
    echo "copied   $name -> $target"
  else
    ln -s "$source" "$target"
    echo "linked   $name -> $target"
  fi
done

echo "Done. Restart Hermes Desktop (or let its plugin watcher pick the file up) to load the themes."
