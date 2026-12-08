#!/bin/sh
# Barra lateral de claude-radar (pestañas Claude · Mis PRs · Reviewer).
#   radar-sidebar.sh toggle [window_id]   prende/apaga (prefix b)
#   radar-sidebar.sh follow [window_id]   la mueve a la ventana actual (hooks de selección)
#   radar-sidebar.sh reflow               tras cerrar un pane: limpia ventanas que quedaron
#                                          solo con sidebars y re-acomoda la barra (hooks de cierre)
#   radar-sidebar.sh prs [window_id]      la abre en "Mis PRs" y le da el foco (prefix P)
#   radar-sidebar.sh focus                le da el foco (Alt-p); Esc lo regresa
# La barra siempre va pegada al borde CONTRARIO al sidebar de workmux (@workmux_sidebar_position),
# a altura completa. El ancho es un porcentaje de la ventana, recordado en @radar_sidebar_pct.
T=/opt/homebrew/bin/tmux
DIR="$HOME/.config/tmux/scripts/radar"
REQ="$HOME/.local/state/prt/tab_request"
LOCK="/tmp/radar-sidebar.$(id -u).lock"
DEFAULT_PCT=30
MIN_PCT=15
MAX_PCT=45

on() { [ "$($T show -gv @radar_sidebar_on 2>/dev/null)" = "1" ]; }
sidebar() { $T list-panes -a -F '#{pane_id} #{window_id} #{window_panes} #{@radar_sidebar}' | awk '$4==1{print $1, $2, $3; exit}'; }
current() { $T display -p '#{window_id}'; }
pct() {
  p=$($T show -gv @radar_sidebar_pct 2>/dev/null)
  case "$p" in ''|*[!0-9]*) p=$DEFAULT_PCT ;; esac
  [ "$p" -lt $MIN_PCT ] && p=$MIN_PCT
  [ "$p" -gt $MAX_PCT ] && p=$MAX_PCT
  echo "$p"
}
# workmux a la izquierda → barra a la derecha (y al revés)
side() { [ "$($T show -gv @workmux_sidebar_position 2>/dev/null)" = "right" ] && echo left || echo right; }
bflag() { [ "$(side)" = left ] && echo "-b"; }

# Candado: los hooks llegan en ráfaga (pane-exited + after-kill-pane + select-window).
lock() {
  i=0
  while ! mkdir "$LOCK" 2>/dev/null; do
    # candado huérfano (proceso muerto) de más de 10 s
    age=$(( $(date +%s) - $(stat -f %m "$LOCK" 2>/dev/null || date +%s) ))
    if [ "$age" -gt 10 ]; then rmdir "$LOCK" 2>/dev/null; continue; fi
    i=$((i + 1)); [ "$i" -gt 40 ] && return 1
    sleep 0.1
  done
  trap 'rmdir "$LOCK" 2>/dev/null' EXIT INT TERM
}

# ¿La barra está bien puesta? (altura completa y pegada a su borde, medido contra los demás panes)
placed_ok() {
  win=$($T display -p -t "$1" '#{window_id}' 2>/dev/null) || return 1
  $T list-panes -t "$win" -F '#{pane_id} #{pane_left} #{pane_right} #{pane_top} #{pane_bottom}' |
    awk -v me="$1" -v side="$(side)" '
      NR == 1 { L = $2; Tp = $4 }
      { if ($3 > R) R = $3; if ($5 > B) B = $5; if ($2 < L) L = $2; if ($4 < Tp) Tp = $4 }
      $1 == me { l = $2; r = $3; t = $4; b = $5; found = 1 }
      END {
        if (!found || t != Tp || b != B) exit 1
        if (side == "right") exit (r == R ? 0 : 1)
        exit (l == L ? 0 : 1)
      }'
}

# Guarda el ancho actual como porcentaje, solo si la barra está bien puesta (si no, es basura de un reflow).
remember() {
  placed_ok "$1" || return 0
  set -- $($T display -p -t "$1" '#{pane_width} #{window_width}' 2>/dev/null)
  [ -n "$2" ] && [ "$2" -gt 0 ] || return 0
  p=$(( ($1 * 100 + $2 / 2) / $2 ))
  [ "$p" -lt $MIN_PCT ] && p=$MIN_PCT
  [ "$p" -gt $MAX_PCT ] && p=$MAX_PCT
  $T set -g @radar_sidebar_pct "$p"
}

# Pone la barra en su borde y con su ancho. Si está en el lugar equivocado, la re-ancla.
place() {
  sb="$1"; win="$2"
  if ! placed_ok "$sb"; then
    other=$(edge_pane "$win")
    if [ -n "$other" ]; then
      $T join-pane -d -fh $(bflag) -l "$(pct)%" -s "$sb" -t "$other" 2>/dev/null
      wm_reflow "$win"
    fi
  fi
  set -- $($T display -p -t "$sb" '#{pane_width} #{window_width}' 2>/dev/null)
  [ -n "$2" ] || return 0
  want=$(( $2 * $(pct) / 100 ))
  d=$(( $1 - want )); [ "$d" -lt 0 ] && d=$(( -d ))
  [ "$d" -gt 1 ] && $T resize-pane -t "$sb" -x "$want" 2>/dev/null
  return 0
}

# Pane (que no sea la barra) pegado al borde donde va la barra: join-pane -f inserta junto a él.
edge_pane() {
  $T list-panes -t "$1" -F '#{pane_id} #{pane_left} #{pane_right} #{@radar_sidebar}' 2>/dev/null |
    awk -v side="$(side)" '$4 != 1 {
      if (side == "right") { if (id == "" || $3 > best) { best = $3; id = $1 } }
      else                 { if (id == "" || $2 < best) { best = $2; id = $1 } } }
      END { if (id != "") print id }'
}

# workmux re-ajusta el ancho de su sidebar en esa ventana (si no, se queda con el hueco que deja la barra)
wm_reflow() { [ -n "$1" ] && "$HOME/.local/bin/workmux" _sidebar-reflow --window "$1" >/dev/null 2>&1; }

# Ventanas que se quedaron solo con sidebars (workmux y/o radar) → se cierran.
# tmux pasa a otra ventana de la sesión; si era la última, detach-on-destroy=off
# te manda a otra sesión activa en vez de dejarte en una pantalla vacía.
tidy() {
  $T list-panes -a -F '#{window_id}	#{pane_current_command}	#{@radar_sidebar}	#{pane_dead}' |
    awk -F'\t' '{ w[$1]=1; if (!($2=="workmux" || $3=="1" || $4=="1")) real[$1]=1 }
                END { for (k in w) if (!(k in real)) print k }' |
    while read -r w; do $T kill-window -t "$w" 2>/dev/null; done
}

follow() {
  on || return 0
  target="${1:-$(current)}"
  [ -n "$target" ] || return 0
  sb=$(sidebar)
  if [ -z "$sb" ]; then
    first=$(edge_pane "$target")
    [ -n "$first" ] || return 0
    id=$($T split-window -d -fh $(bflag) -l "$(pct)%" -t "$first" -P -F '#{pane_id}' "/usr/bin/python3 $DIR/sidebar.py")
    [ -n "$id" ] && $T set -p -t "$id" @radar_sidebar 1
    return 0
  fi
  set -- $sb   # $1 pane  $2 ventana  $3 panes en esa ventana
  if [ "$2" != "$target" ]; then
    remember "$1"
    first=$(edge_pane "$target")
    if [ -n "$first" ]; then
      $T join-pane -d -fh $(bflag) -l "$(pct)%" -s "$1" -t "$first" 2>/dev/null
      wm_reflow "$2"        # la ventana que dejó: que workmux no se trague el hueco
      wm_reflow "$target"
    fi
  else
    place "$1" "$2"
  fi
}

reflow() {
  sleep 0.15          # dejar que tmux termine de quitar el pane
  tidy
  sleep 0.1
  follow "$(current)"
  sb=$(sidebar)
  [ -n "$sb" ] && set -- $sb && place "$1" "$2"
}

focus() {
  sb=$(sidebar)
  [ -n "$sb" ] && $T select-pane -t "${sb%% *}"
}

case "$1" in
  toggle)
    lock || exit 0
    if on; then
      $T set -g @radar_sidebar_on 0
      $T list-panes -a -F '#{pane_id} #{@radar_sidebar}' | awk '$2==1{print $1}' |
        while read -r id; do remember "$id"; $T kill-pane -t "$id"; done
    else
      $T set -g @radar_sidebar_on 1
      follow "$2"
    fi ;;
  follow) lock || exit 0; follow "$2" ;;
  reflow) lock || exit 0; reflow ;;
  prs)
    mkdir -p "$(dirname "$REQ")" && echo mine > "$REQ"
    lock || exit 0
    if ! on; then $T set -g @radar_sidebar_on 1; fi
    follow "$2"
    sleep 0.1
    focus ;;
  focus) focus ;;
esac
"$DIR/radar-scan" >/dev/null 2>&1 &
exit 0
