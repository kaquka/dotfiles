#!/bin/sh
# SessionStart: le dice a herdr-core cómo reanudar esta sesión tras un reinicio (OSC 7577).
# Fuera de la app de herdr no hace nada. Quitar cuando Claude lo reporte solo (herdr-core#510).
[ -n "${OSC7577_TOKEN:-}" ] || exit 0
input=$(cat 2>/dev/null) || exit 0
get() { printf '%s' "$input" | /usr/bin/jq -r "$1 // empty" 2>/dev/null; }
[ -z "$(get .agent_id)" ] || exit 0            # subagentes no
sid=$(get .session_id); log=$(get .transcript_path); dir=$(get .cwd)
[ -n "$sid" ] && [ -n "$log" ] || exit 0

# El dueño es el proceso claude, no el shell del hook (que muere enseguida)
owner=; pid=$$; i=0
while [ "$i" -lt 16 ]; do
  pid=$(ps -o ppid= -p "$pid" 2>/dev/null | tr -d ' ')
  case $pid in ''|0|1) break ;; esac
  case "$(basename "$(ps -o comm= -p "$pid" 2>/dev/null)" 2>/dev/null)" in claude) owner=$pid; break ;; esac
  i=$((i + 1))
done
[ -n "$owner" ] || exit 0
tty=/dev/$(ps -o tty= -p "$owner" 2>/dev/null | tr -d ' ')
[ -c "$tty" ] && [ -w "$tty" ] || exit 0

b64() { printf '%s' "$1" | base64 | tr -d '\r\n'; }
# Sin mensajes no hay transcript y --resume falla: en ese caso abre claude normal
run='test -f "$1" && exec claude --resume "$2"; exec claude'
body="pid=$owner:time=$(date +%s):argv=$(b64 sh),$(b64 -c),$(b64 "$run"),$(b64 sh),$(b64 "$log"),$(b64 "$sid")"
[ -n "$dir" ] && body="$body:cwd=$(b64 "$dir")"
mac=$(printf '%s:%s' "$body" "$OSC7577_TOKEN" | shasum -a 256 | cut -c1-64)
printf '\033]7577;%s:mac=%s\033\\' "$body" "$mac" > "$tty" 2>/dev/null
exit 0
