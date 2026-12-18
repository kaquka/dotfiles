#!/usr/bin/env python3
"""Panel de PRs para herdr. Reutiliza prt.py / prt_view.py del radar de tmux sin modificarlos.

Comparte con tmux el cache de GitHub y los "vistos"; la pestaña, selección y plegados van aparte.
q o Esc cierran. Compatible con /usr/bin/python3 (3.9).
"""
import os
import select
import signal
import sys
import termios
import time
import tty

sys.path.insert(0, os.path.expanduser("~/.config/tmux/scripts/radar"))
import prt  # noqa: E402
import prt_view  # noqa: E402
import sidebar  # noqa: E402

prt.UI_F = os.path.join(prt.STATE_DIR, "ui-herdr.json")
prt_view.TAB_REQUEST = os.path.join(prt.STATE_DIR, "tab_request-herdr")
prt_view.TABS = [t for t in prt_view.TABS if t[0] != "claude"]   # los agentes ya los muestra herdr


def main():
    fd = sys.stdin.fileno()
    old = termios.tcgetattr(fd)
    tty.setcbreak(fd)
    sys.stdout.write("\033[?25l\033[?1000h\033[?1006h")

    def stop(*_):
        raise SystemExit(0)

    signal.signal(signal.SIGTERM, stop)
    signal.signal(signal.SIGHUP, stop)
    ui = prt_view.UI()
    if ui.tab not in dict(prt_view.TABS):
        ui.tab = "mine"
    targets, buf, next_draw = [], b"", 0
    try:
        while True:
            if time.time() >= next_draw:
                try:
                    W, H = os.get_terminal_size()
                except OSError:
                    W, H = 80, 40
                out, targets = prt_view.render(ui, W, H)
                sys.stdout.write("\033[H" + "\n".join("\033[K" + l for l in out) + "\033[J")
                sys.stdout.flush()
                next_draw = time.time() + 1
            if not select.select([fd], [], [], max(0.05, min(0.5, next_draw - time.time())))[0]:
                continue
            data = os.read(fd, 1024)
            if not data:
                return
            buf += data
            if buf == b"\x1b" and select.select([fd], [], [], 0.03)[0]:
                buf += os.read(fd, 1024)
            events, buf = sidebar.parse(buf)
            for e in events:
                if e[0] == "key":
                    if e[1] in ("ESC", "q"):
                        return
                    if e[1].isdigit() and not 1 <= int(e[1]) <= len(prt_view.TABS):
                        continue
                    if prt_view.key(ui, e[1]):
                        next_draw = 0
                elif e[4] == b"M" and e[1] in (0, 64, 65):
                    if prt_view.click(ui, e[2], e[3], targets, e[1]):
                        next_draw = 0
    finally:
        sys.stdout.write("\033[?1000l\033[?1006l\033[?25h")
        sys.stdout.flush()
        termios.tcsetattr(fd, termios.TCSADRAIN, old)


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        pass
