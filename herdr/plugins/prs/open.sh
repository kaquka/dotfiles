#!/bin/sh
# Abre el panel de PRs: open.sh popup|split
H="${HERDR_BIN_PATH:-herdr}"
if [ "$1" = split ]; then
  exec "$H" plugin pane open --plugin local.prs --entrypoint board --placement split --direction right --focus
fi
exec "$H" plugin pane open --plugin local.prs --entrypoint board
