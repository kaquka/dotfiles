#!/usr/bin/env python3
"""Datos de PRs (Mis PRs, Reviewer, Releases) para el mod de la app de herdr. Reutiliza prt.py del radar sin modificarlo.

  export.py            JSON con el árbol (y pide refresco si el cache tiene más de 5 min)
  export.py refresh    consulta GitHub y luego imprime el JSON
  export.py seen KEY…  marca PRs como vistos y luego imprime el JSON
Compatible con /usr/bin/python3 (3.9).
"""
import json
import os
import subprocess
import sys
import time

RADAR = os.path.expanduser("~/.config/tmux/scripts/radar")
sys.path.insert(0, RADAR)
import prt  # noqa: E402

# Repo de planeación (ADRs, RFCs…): sus PRs van en un sub-nodo al final de cada feature.
# Se configura en ~/.config/prt/config.json: "planning": {"repo": "acme-adr", "label": "Planning"}.
PLANNING = prt.config().get("planning") or {}
DDD_REPO = PLANNING.get("repo")
DDD_LABEL = PLANNING.get("label") or "Planning"
ORDER = ("changes", "foreign", "dismissed", "rv_pending", "rv_new", "conflict", "approved", "waiting", "rel_other",
         "rv_changes", "rv_commented", "rv_approved", "draft", "new")
ACTION = prt.MINE_ACTION + prt.REVIEW_ACTION


def fetch(wait):
    cmd = ["/usr/bin/python3", os.path.join(RADAR, "prt.py"), "fetch"]
    if wait:
        subprocess.run(cmd, capture_output=True, timeout=90)
    else:
        subprocess.Popen(cmd, start_new_session=True, stdin=subprocess.DEVNULL,
                         stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def refresh_if_old():
    try:
        last = os.path.getmtime(prt.ATTEMPT_F)
    except OSError:
        last = 0
    if time.time() - last > 300 and not os.path.isdir(prt.LOCK):
        fetch(wait=False)


def acts(lst):
    return any(i["kind"] == "open" and (i["status"] in ACTION or "conflict" in i["flags"]) for i in lst)


def totals(lst):
    c = prt.counts(lst)
    return [{"s": k, "n": c[k]} for k in ORDER if c.get(k)]


def pr(it, linear_ws):
    n = it["node"]
    out = {"key": it["key"], "short": it["short"], "status": it["status"],
           "reason": it["reason"], "kind": it["kind"], "flags": it["flags"], "title": n.get("title") or "",
           "url": n["url"], "branch": n.get("headRefName") or "", "base": n.get("baseRefName") or "",
           "author": (n.get("author") or {}).get("login") or "", "mine": n.get("_my_prs") or []}
    ids = n.get("_linear") or []
    out["linear"] = [{"id": x, "url": "https://linear.app/%s/issue/%s" % (linear_ws, x) if linear_ws else None} for x in ids]
    if it["kind"] != "open":
        return out
    ch = prt.checks_of(n)
    out["checks"] = {"ok": ch["ok"], "total": ch["total"], "failed": list(ch["failed"])[:3]}
    foreign, base = it.get("foreign") or [], it.get("base_oid")
    out["diff"] = "%s/files/%s..%s" % (n["url"], base, foreign[-1]["oid"]) if foreign and base else n["url"] + "/files"
    last = {}
    for r in prt.reviews_of(n):
        last[r["author"]["login"]] = r["state"]
    req = list(prt.requested(n))
    out["reviews"] = [{"who": r, "state": "PENDING"} for r in req] + \
        [{"who": a, "state": s} for a, s in last.items() if a not in req]
    out["commits"] = [{"who": prt.who(c), "msg": c.get("messageHeadline") or ""} for c in (foreign or prt.commits_of(n))[-3:]]
    out["foreign"] = len(foreign)
    return out


def group(name, lst, ws, split=True):
    ddd = [i for i in lst if split and DDD_REPO and i["node"]["repository"]["name"] == DDD_REPO]
    rest = [i for i in lst if i not in ddd]
    live = sorted([i for i in rest if i["kind"] != "merged"],
                  key=lambda i: (i["kind"] != "open", prt.RANK.get(i["status"], 9), i["short"]))
    merged = sorted([i for i in rest if i["kind"] == "merged"], key=lambda i: -(prt.ts(i["node"].get("mergedAt")) or 0))
    return {"name": name, "acts": acts(lst), "totals": totals(lst), "prs": [pr(i, ws) for i in live],
            "merged": [pr(i, ws) for i in merged],
            "ddd": group(DDD_LABEL, ddd, ws, split=False) if ddd else None}


def snapshot():
    st, now = prt.load_json(prt.STATE_F, {}), time.time()
    cfg = prt.config()
    ws = (cfg.get("linear") or {}).get("workspace")
    err = None
    if os.path.exists(prt.ERROR_F):
        with open(prt.ERROR_F) as f:
            err = f.read().strip()[:200]
    tabs = {}
    for t in ("mine", "review", "release"):
        its = prt.items(st, t, cfg, now=now) if st else []
        active, done = prt.features(its, now)
        split = t != "release"
        tabs[t] = {"totals": totals(its), "todo": sum(i["status"] in ACTION and not i["hidden"] for i in its),
                   "active": [group(n, l, ws, split) for n, l in active], "done": [group(n, l, ws, split) for n, l in done],
                   "hidden": [pr(i, ws) for i in its if i["hidden"] and i["kind"] == "open"]}
    return {"fetched_at": st.get("fetched_at"), "me": st.get("me"), "busy": os.path.isdir(prt.LOCK), "error": err, "tabs": tabs}


def main(argv):
    if argv[1:2] == ["refresh"]:
        fetch(wait=True)
    elif argv[1:2] == ["seen"]:
        prt.mark_seen(argv[2:])
    else:
        refresh_if_old()
    json.dump(snapshot(), sys.stdout, ensure_ascii=False)


if __name__ == "__main__":
    main(sys.argv)
