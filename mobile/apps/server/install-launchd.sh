#!/usr/bin/env bash
# Run the update server at login and restart it if it stops.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
LABEL=com.srsholmes.idotmatrix
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
LOG="$HOME/Library/Logs/idotmatrix-server.log"
cat > "$PLIST" <<XML
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key><array><string>$(command -v bun)</string><string>$HERE/server.ts</string></array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>10</integer>
  <key>ProcessType</key><string>Background</string>
  <key>StandardOutPath</key><string>$LOG</string>
  <key>StandardErrorPath</key><string>$LOG</string>
</dict></plist>
XML
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
# A copy started by hand would keep the port.
pkill -f "$HERE/server.ts" || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"
echo "Installed $LABEL"
