#!/usr/bin/env python3
"""Safety gate for auto-shipped StuntMonke changes (run in a web-app worktree after the files are copied in).
Scans only the ADDED lines of the diff. Anything that touches storage, cookies, other windows, dynamic code or a new web host holds the change for a human."""
import re, subprocess, sys
wd = sys.argv[1]
def git(*a): return subprocess.run(["git", "-C", wd, *a], capture_output=True, text=True, errors="replace").stdout
RISKY = ["document.cookie", "eval(", "new Function", "localStorage", "sessionStorage", "indexedDB", "window.top", "top.location", "parent.", "postMessage",
         "WebSocket", "XMLHttpRequest", "sendBeacon", "importScripts", "document.write", "createElement(\"script\")", "createElement('script')", "<script", "SecureStore",
         "serviceWorker", "caches.", "window.open", "location.href", "location.assign", "location.replace", "navigator.credentials", "navigator.clipboard.read"]
files = [f for f in git("diff", "--name-only").split() if f]
bad = []
base_hosts = set()
for f in git("ls-files", "public/viewer").split():
    if re.fullmatch(r"public/viewer/stunt[A-Za-z0-9\-]*\.(js|html)", f):
        base_hosts |= set(re.findall(r"https?://([A-Za-z0-9.\-]+)", git("show", f"HEAD:{f}")))
for f in files:
    if not (re.fullmatch(r"public/viewer/stunt[A-Za-z0-9\-]*\.(js|html)", f) or f == "scripts/web/check-stunt.mjs"):
        bad.append(f"{f}: not an allowed file"); continue
    d = git("diff", "-U0", "--", f)
    for line in d.splitlines():
        if not line.startswith("+") or line.startswith("+++"): continue
        for t in RISKY:
            if t in line: bad.append(f"{f}: new `{t}` -> {line[1:90].strip()}")
        for h in re.findall(r"https?://([A-Za-z0-9.\-]+)", line):
            if h not in base_hosts: bad.append(f"{f}: new web host {h}")
        if re.search(r"fetch\(\s*[\"'`]https?://", line): bad.append(f"{f}: new absolute fetch -> {line[1:90].strip()}")
if bad:
    print("HELD:\n  " + "\n  ".join(dict.fromkeys(bad))); sys.exit(1)
print("gate ok:", len(files), "files")
