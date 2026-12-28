#!/bin/sh
# Installs Agent Plainsight for you only, without a password. Run it again to update.
#   curl -fsSL https://raw.githubusercontent.com/Serxav/agent-plainsight/main/install.sh | sh
#   ... | sh -s -- --uninstall    removes everything it installed
# It leaves the command in ~/.local/bin and, on a Mac, the app in ~/Applications.
set -eu
main() {
  from="${PLAINSIGHT_FROM:-https://github.com/Serxav/agent-plainsight/releases/latest/download}"
  bin="$HOME/.local/bin"; app="${PLAINSIGHT_APP:-$HOME/Applications/Agent Plainsight.app}"; mark='# added by Agent Plainsight'
  ours() { [ "$(/usr/bin/plutil -extract CFBundleIdentifier raw "$app/Contents/Info.plist" 2>/dev/null)" = io.github.agent-plainsight ]; }
  fail() { echo "Agent Plainsight: $1 Nothing was changed." >&2; exit 1; }

  if [ "${1:-}" = --uninstall ]; then
    if [ "$(uname -s)" = Darwin ] && [ -e "$app" ] && ours; then
      rm -rf "$app" "$HOME/Library/WebKit/io.github.agent-plainsight" "$HOME/Library/Preferences/io.github.agent-plainsight.plist"
    fi
    rm -f "$bin/plainsight"; rm -rf "$HOME/.agent-plainsight"
    for f in .zshrc .bashrc .profile; do
      if grep -qs "$mark" "$HOME/$f"; then t="$(mktemp)"; grep -v "$mark" "$HOME/$f" > "$t" || true; cat "$t" > "$HOME/$f"; rm -f "$t"; fi
    done
    echo "Agent Plainsight is gone. The history of your agents was not touched."; return
  fi

  case "$(uname -s)" in Darwin) os=macos ;; Linux) os=linux ;; *) fail "on Windows, use the PowerShell line of the README." ;; esac
  case "$(uname -m)" in arm64 | aarch64) cpu=arm64 ;; x86_64 | amd64) cpu=x64 ;; *) fail "there is no program for this processor yet." ;; esac
  # a terminal that runs translated on an Apple chip says x86_64
  if [ $os = macos ] && [ "$(sysctl -n hw.optional.arm64 2>/dev/null || echo 0)" = 1 ]; then cpu=arm64; fi
  name="agent-plainsight-$os-$cpu"; new="$(mktemp -d)"; trap 'rm -rf "$new"' EXIT
  get() {   # downloads a file and keeps it only with its published fingerprint
    curl -fsSL -o "$new/$1" "$from/$1" || fail "$1 could not be downloaded."
    want="$(awk -v n="$1" '$2 == n { print $1 }' "$new/SHA256SUMS")"
    if command -v sha256sum >/dev/null; then got="$(sha256sum "$new/$1")"; else got="$(shasum -a 256 "$new/$1")"; fi
    if [ -z "$want" ] || [ "$want" != "${got%% *}" ]; then fail "the download is damaged."; fi
  }
  echo "Downloading Agent Plainsight..."
  curl -fsSL -o "$new/SHA256SUMS" "$from/SHA256SUMS" || fail "it could not be downloaded. Is there a connection?"
  get "$name"; with_app=no
  if [ $os = macos ] && [ "$(sw_vers -productVersion | cut -d. -f1)" -ge 14 ] && { [ ! -e "$app" ] || ours; }; then
    get "$name-app.zip"; /usr/bin/ditto -xk "$new/$name-app.zip" "$new/app"; with_app=yes
  fi

  mkdir -p "$bin"; chmod +x "$new/$name"; mv -f "$new/$name" "$bin/plainsight"
  if [ $with_app = yes ]; then mkdir -p "$(dirname "$app")"; rm -rf "$app"; mv "$new/app/Agent Plainsight.app" "$app"; fi
  if [ -n "${PLAINSIGHT_QUIET:-}" ]; then return; fi   # the update button: the terminal is left as it is
  echo; echo "Ready: Agent Plainsight $("$bin/plainsight" --version)"
  if [ $with_app = yes ]; then echo "  The app:       open ~/Applications/\"Agent Plainsight.app\""; fi
  case ":$PATH:" in
    *":$bin:"*) echo "  In a terminal: plainsight" ;;
    *) case "${SHELL:-}" in */zsh) rc=.zshrc ;; */bash) rc=.bashrc ;; *) rc=.profile ;; esac
       grep -qs "$mark" "$HOME/$rc" || printf '\nexport PATH="$HOME/.local/bin:$PATH" %s\n' "$mark" >> "$HOME/$rc"
       echo "  In a terminal: open a new one and type plainsight   (one line was added to ~/$rc)" ;;
  esac
}
main "$@"
