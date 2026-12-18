#!/usr/bin/env python3
"""Imprime el resumen de PRs para la barra de herdr y publica $pr en cada espacio.

Cruza repo + rama del espacio con el cache de prt.py. Si el cache tiene más de 5 min, pide un
refresco en segundo plano (igual que prt-tick en tmux; comparten candado).
"""
import json
import os
import re
import subprocess
import sys
import time

RADAR = os.path.expanduser("~/.config/tmux/scripts/radar")
sys.path.insert(0, RADAR)
import prt  # noqa: E402

HERDR = os.environ.get("HERDR_BIN_PATH") or "/opt/homebrew/bin/herdr"


def run(*cmd):
    try:
        return subprocess.run(cmd, capture_output=True, text=True, timeout=5).stdout.strip()
    except (OSError, subprocess.SubprocessError):
        return ""


def refresh_if_old():
    try:
        last = os.path.getmtime(prt.ATTEMPT_F)
    except OSError:
        last = 0
    if time.time() - last > 300 and not os.path.isdir(prt.LOCK):
        subprocess.Popen(["/usr/bin/python3", os.path.join(RADAR, "prt.py"), "fetch"], start_new_session=True,
                         stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def label(it):
    n = it["node"]
    ch = prt.checks_of(n)
    ci = ""
    if ch["total"]:
        ci = " ✗CI" if ch["failed"] else " %d/%d" % (ch["ok"], ch["total"])
    warn = " ⚠" if "conflict" in it["flags"] and it["status"] != "conflict" else ""
    return "%s #%s%s%s" % (prt.GLYPH.get(it["status"], "·"), n["number"], warn, ci)


def publish(by_branch):
    try:
        spaces = json.loads(run(HERDR, "workspace", "list"))["result"]["workspaces"]
        panes = json.loads(run(HERDR, "pane", "list"))["result"]["panes"]
    except (ValueError, KeyError, TypeError):
        return
    for ws in spaces:
        wid = ws["workspace_id"]
        cwd = (ws.get("worktree") or {}).get("checkout_path") or \
            next((p.get("cwd") for p in panes if p.get("workspace_id") == wid and p.get("cwd")), None)
        if not cwd:
            continue
        repo = re.sub(r"\.git$", "", run("git", "-C", cwd, "remote", "get-url", "origin")).split("/")[-1]
        it = by_branch.get((repo, run("git", "-C", cwd, "branch", "--show-current")))
        tok = ["--token", "pr=" + label(it), "--ttl-ms", "120000"] if it else ["--clear-token", "pr"]
        run(HERDR, "workspace", "report-metadata", wid, "--source", "local.prs", *tok)


def main():
    refresh_if_old()
    st = prt.load_json(prt.STATE_F, {})
    if not st:
        print("PRs: cargando")
        return
    tabs = {t: prt.items(st, t) for t in ("mine", "review", "release")}
    publish({(i["node"]["repository"]["name"], i["node"].get("headRefName")): i
             for t in ("review", "mine") for i in tabs[t] if i["kind"] == "open"})
    parts = []
    for t, name, keys in (
            ("mine", "PRs", ("foreign", "dismissed", "changes", "conflict", "approved", "waiting", "draft")),
            ("review", "review", ("rv_pending", "rv_new")),
            ("release", "release", ("changes", "approved", "conflict", "waiting", "rel_other", "draft"))):
        c = prt.counts(tabs[t])
        txt = " ".join("%s%d" % (prt.GLYPH[k], c[k]) for k in keys if c.get(k))
        if txt:
            parts.append(name + " " + txt)
    if os.path.exists(prt.ERROR_F):
        parts.append("sin actualizar")
    print(" │ ".join(parts) or "PRs al día")


if __name__ == "__main__":
    main()
