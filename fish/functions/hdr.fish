function hdr --description "Abre herdr sin heredar el pane de tmux (sus hooks pintarían el pane equivocado)"
    env -u TMUX -u TMUX_PANE herdr $argv
end
