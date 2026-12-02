#!/usr/bin/env bash
# in-this-town installer for Mac and Linux. One line, no admin password, no Python, no git, no ffmpeg:
#   curl -fsSL https://raw.githubusercontent.com/macoveigabriela8/in-this-town/main/install.sh | bash -s -- claude
#   (or: ... | bash -s -- antigravity   ·   ... | bash -s -- both)
# It puts the skill in the AI app's skills folder, brings its own Node if the computer has none (in ~/.in-this-town),
# then runs the skill's setup (packages, the free voice, a browser if Chrome/Edge is missing) and says ALL SET.
set -euo pipefail

APP="${1:-both}"
SRC="${IN_THIS_TOWN_SRC:-https://github.com/macoveigabriela8/in-this-town/archive/refs/heads/main.tar.gz}"
# run from a downloaded or cloned copy (bash install.sh): install from that copy, no download
if [ -z "${IN_THIS_TOWN_SRC:-}" ] && [ -n "${BASH_SOURCE[0]:-}" ] && [ -f "${BASH_SOURCE[0]}" ]; then
  HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
  [ -f "$HERE/town.mjs" ] && [ -f "$HERE/SKILL.md" ] && SRC="$HERE"
fi
TOOLS="$HOME/.in-this-town"
say() { printf '%s\n' "$*"; }
need() { command -v "$1" >/dev/null 2>&1 || { say "✗ This computer is missing '$1', which every Mac and Linux has. Install it, then run this again."; exit 1; }; }
need curl; need tar

# Antigravity has read skills from more than one folder over its versions: the skill is linked into each of them
GEMINI=("$HOME/.gemini/antigravity/skills/in-this-town" "$HOME/.gemini/config/skills/in-this-town" "$HOME/.gemini/skills/in-this-town")
# Claude Code reads skills from $CLAUDE_CONFIG_DIR/skills when that is set (a second login), else ~/.claude/skills
CLAUDE_SKILL="${CLAUDE_CONFIG_DIR:-$HOME/.claude}/skills/in-this-town"
case "$APP" in
  claude)      TARGETS=("$CLAUDE_SKILL") ;;
  antigravity) TARGETS=("${GEMINI[@]}") ;;
  both|*)      TARGETS=("$CLAUDE_SKILL" "${GEMINI[@]}") ;;
esac
MAIN="${TARGETS[0]}"
say "in-this-town: installing into $MAIN"

# 1. Node: use the computer's own if it is 18 or newer, otherwise bring a private copy (no admin needed)
NODE=""
if command -v node >/dev/null 2>&1; then
  major="$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)"
  [ "$major" -ge 18 ] 2>/dev/null && NODE="$(command -v node)"
fi
if [ -z "$NODE" ] && [ -x "$TOOLS/node/bin/node" ]; then NODE="$TOOLS/node/bin/node"; fi
if [ -z "$NODE" ]; then
  os="$(uname -s)"; arch="$(uname -m)"
  case "$os" in Darwin) os=darwin ;; Linux) os=linux ;; *) say "✗ Unknown system $os: use install.ps1 on Windows."; exit 1 ;; esac
  case "$arch" in arm64|aarch64) arch=arm64 ;; x86_64|amd64) arch=x64 ;; *) say "✗ Unknown processor $arch."; exit 1 ;; esac
  ver="$(curl -fsSL https://nodejs.org/dist/index.json | tr '{' '\n' | grep '"lts":"' | head -1 | sed 's/.*"version":"\([^"]*\)".*/\1/' || true)"
  case "$ver" in v[0-9]*) ;; *) ver="v22.12.0" ;; esac
  say "… this computer has no Node: bringing a private copy ($ver, about 50 MB, one time)"
  mkdir -p "$TOOLS/node"
  curl -fsSL "https://nodejs.org/dist/$ver/node-$ver-$os-$arch.tar.gz" | tar -xz -C "$TOOLS/node" --strip-components=1
  NODE="$TOOLS/node/bin/node"
fi
say "✓ Node $("$NODE" -v) at $NODE"

# 2. The skill's files (a fresh copy; packages and the voice cache are kept when updating)
mkdir -p "$MAIN"
if [ -d "$SRC" ] && [ "$(cd "$SRC" && pwd -P)" = "$(cd "$MAIN" && pwd -P)" ]; then
  : # already running from the installed folder
elif [ -d "$SRC" ]; then
  (cd "$SRC" && tar -cf - --exclude=node_modules --exclude=.git --exclude=.cache --exclude=.browser --exclude=town-videos .) | tar -xf - -C "$MAIN"
else
  curl -fsSL "$SRC" | tar -xz -C "$MAIN" --strip-components=1
fi
chmod +x "$MAIN/town" 2>/dev/null || true
say "✓ skill files"

# 3. A second app gets a link to the same folder (one copy of the packages and the voice)
for t in "${TARGETS[@]:1}"; do
  mkdir -p "$(dirname "$t")"
  [ -e "$t" ] || [ -L "$t" ] || ln -s "$MAIN" "$t"
  say "✓ also linked for: $t"
done

# 4. Setup: packages, browser, the free voice
PATH="$(dirname "$NODE"):$PATH" "$NODE" "$MAIN/town.mjs" setup
say ""
say "Installed. Ask your AI: «Make me an In this town short» (it will offer 3 story ideas),"
say "or give it your own: «In this town, everybody … except me. Make me a video.»"
