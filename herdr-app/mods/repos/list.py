#!/usr/bin/env python3
"""Repos y worktrees locales en JSON para el buscador. Raíz, alias y nombres salen de las variables WM_* de fish (las de `wm`)."""
import json, os, subprocess

HOME = os.path.expanduser("~")


def fish_vars():
    code = 'for v in WM_ROOT WM_ALIASES WM_SESSIONS; for x in $$v; echo $v=$x; end; end'
    out = {"WM_ROOT": [], "WM_ALIASES": [], "WM_SESSIONS": []}
    try:
        for line in subprocess.run(["/opt/homebrew/bin/fish", "-c", code], capture_output=True, text=True, timeout=5).stdout.splitlines():
            k, _, v = line.partition("=")
            if k in out:
                out[k].append(v)
    except (OSError, subprocess.SubprocessError):
        pass
    return out


def scan(base, depth=3):
    """Carpetas con .git, sin entrar a los repos."""
    try:
        dirs = sorted((e for e in os.scandir(base) if e.is_dir() and e.name != "node_modules" and not e.name.startswith(".")), key=lambda e: e.name)
    except OSError:
        return
    for e in dirs:
        if os.path.exists(os.path.join(e.path, ".git")):
            yield e.path
        elif depth > 1:
            yield from scan(e.path, depth - 1)


def read(path):
    try:
        with open(path) as f:
            return f.read().strip()
    except OSError:
        return ""


def describe(path):
    """(rama, repo principal si es worktree)"""
    git, main = os.path.join(path, ".git"), None
    if os.path.isfile(git):
        git = os.path.normpath(os.path.join(path, read(git).removeprefix("gitdir:").strip()))
        if "/.git/worktrees/" in git:
            main = os.path.basename(git.split("/.git/worktrees/")[0])
        elif "/worktrees/" in git:
            main = os.path.basename(git.split("/worktrees/")[0]).removesuffix(".git")
    head = read(os.path.join(git, "HEAD"))
    return head.removeprefix("ref: refs/heads/") if head.startswith("ref:") else head[:8], main


def main():
    v = fish_vars()
    roots = [v["WM_ROOT"][0] if v["WM_ROOT"] else f"{HOME}/dev/work", f"{HOME}/dev/personal"]
    names = dict(p.split("=", 1) for p in v["WM_SESSIONS"] if "=" in p)
    aliases = {}
    for p in v["WM_ALIASES"]:
        a, _, d = p.partition("=")
        aliases.setdefault(d, []).append(a)
    out = []
    for root in roots:
        for path in scan(root):
            d = os.path.basename(path)
            branch, parent = describe(path)
            mine = aliases.get(d, []) if os.path.dirname(path) == root else []
            out.append({"path": path, "dir": d, "name": names.get(d, d) if not parent or mine else d, "aliases": mine,
                        "branch": branch, "worktree": None if mine else parent, "where": os.path.dirname(path).replace(HOME, "~", 1)})
    print(json.dumps(out))


main()
