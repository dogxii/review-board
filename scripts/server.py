#!/usr/bin/env python3
"""
Review Board — Zero-dependency Python 3 fallback server.
Use when Node.js / Bun is unavailable. Binds strictly to 127.0.0.1.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import secrets
import sys
import tempfile
import time
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlparse

ASSETS_DIR = (Path(__file__).resolve().parent / ".." / "assets").resolve()
SLUG_RE = re.compile(r"^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$")
LOCAL_ORIGIN_RE = re.compile(r"^https?://(127\.0\.0\.1|localhost)(:\d+)?$", re.I)

MIME = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".mjs": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".gif": "image/gif",
}
SESSION_MEDIA_EXTS = {".png", ".jpg", ".jpeg", ".webp", ".gif", ".svg"}


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def valid_slug(slug: str) -> bool:
    return bool(slug and SLUG_RE.match(slug) and ".." not in slug)


def read_json(path: Path, default):
    try:
        if not path.exists():
            return json.loads(json.dumps(default))
        txt = path.read_text("utf-8").strip()
        return json.loads(txt) if txt else json.loads(json.dumps(default))
    except Exception:
        return json.loads(json.dumps(default))


def write_json_atomic(path: Path, data) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(prefix=path.name + ".", suffix=".tmp", dir=str(path.parent))
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(data, f, indent=2, ensure_ascii=False)
            f.write("\n")
        os.replace(tmp_name, path)
    finally:
        if os.path.exists(tmp_name):
            os.unlink(tmp_name)


def pick_localized(val, lang=None, fallback="en"):
    if isinstance(val, str):
        return val
    if isinstance(val, dict):
        if lang and isinstance(val.get(lang), str):
            return val[lang]
        if fallback and isinstance(val.get(fallback), str):
            return val[fallback]
        for v in val.values():
            if isinstance(v, str):
                return v
    return ""


def load_session(root: Path, slug: str, requested_lang: str | None = None) -> dict:
    sdir = (root / slug).resolve()
    if not str(sdir).startswith(str(root.resolve()) + os.sep) or not sdir.exists():
        raise FileNotFoundError(slug)

    raw_board = read_json(sdir / "board.json", {"version": 1, "id": slug, "title": slug, "subtitle": "", "sections": []})
    locales = raw_board.get("locales") if isinstance(raw_board.get("locales"), list) and raw_board.get("locales") else None
    default_lang = raw_board.get("defaultLang") or raw_board.get("lang") or (locales[0] if locales else "en")
    eff_lang = requested_lang if (locales and requested_lang in locales) else (default_lang if locales else requested_lang or default_lang)

    raw_comments = read_json(sdir / "comments.json", {"version": 1, "threads": {}})
    votes = read_json(sdir / "votes.json", {"version": 1, "votes": {}})
    state = read_json(sdir / "state.json", {"version": 1, "sections": {}})

    sec_dir = sdir / "sections"
    seen = set()
    claimed = set()
    entries = []
    for item in raw_board.get("sections", []):
        sid = item.get("id")
        if not sid:
            continue
        fval = item.get("file")
        if isinstance(fval, dict):
            rel = pick_localized(fval, eff_lang, default_lang) or f"sections/{sid}.md"
            for r in fval.values():
                if isinstance(r, str):
                    claimed.add(r)
        else:
            rel = fval or f"sections/{sid}.md"
        p = (sdir / rel).resolve()
        if not str(p).startswith(str(sdir) + os.sep):
            continue
        exists = p.exists()
        ready = False if item.get("ready") is False else exists
        seen.add(sid)
        claimed.add(rel)
        entries.append((sid, pick_localized(item.get("title"), eff_lang, default_lang), rel, p, exists, ready))

    if sec_dir.exists():
        for p in sorted(sec_dir.iterdir(), key=lambda x: x.name):
            if p.suffix.lower() not in (".md", ".html"):
                continue
            rel = f"sections/{p.name}"
            if rel in claimed:
                continue
            sid = re.sub(r"\.(zh|en)$", "", p.stem)
            if sid in seen:
                continue
            seen.add(sid)
            entries.append((sid, "", rel, p, True, True))

    resolved_threads = {}
    for k, th in raw_comments.get("threads", {}).items():
        if not isinstance(th, dict):
            continue
        resolved_threads[k] = {
            **th,
            "anchorLabel": pick_localized(th.get("anchorLabel"), eff_lang, default_lang) or th.get("anchorId", ""),
            "messages": [{**m, "body": pick_localized(m.get("body"), eff_lang, default_lang)} for m in th.get("messages", [])],
        }
    comments = {**raw_comments, "threads": resolved_threads}

    sec_states = state.get("sections", {})
    threads = comments.get("threads", {})
    sections = []
    for sid, title, rel, p, exists, ready in entries:
        raw = p.read_text("utf-8") if (exists and ready) else ""
        if not title:
            m = re.search(r"^#\s+(.+)$", raw, re.M)
            title = m.group(1).strip() if m else sid
        st = sec_states.get(sid, {})
        sec_threads = [t for t in threads.values() if t.get("sectionId") == sid and t.get("messages")]
        sec_open = sum(1 for t in sec_threads if t.get("status") != "resolved")
        sec_needs = sum(
            1 for t in sec_threads if t.get("status") != "resolved" and t["messages"][-1].get("author") == "human"
        )
        sections.append(
            {
                "id": sid,
                "title": title,
                "file": rel,
                "ready": ready,
                "updatedAt": datetime.fromtimestamp(p.stat().st_mtime, timezone.utc).isoformat().replace("+00:00", "Z") if exists else None,
                "status": st.get("status", "ready") if ready else "planned",
                "revision": st.get("revision", 1),
                "openThreads": sec_open,
                "needsReply": sec_needs,
                "markdown": raw,
            }
        )

    board = {
        **raw_board,
        "id": slug,
        "title": pick_localized(raw_board.get("title"), eff_lang, default_lang) or slug,
        "subtitle": pick_localized(raw_board.get("subtitle"), eff_lang, default_lang),
        "lang": eff_lang,
        "locales": locales or [eff_lang],
    }

    open_threads = sum(1 for t in threads.values() if t.get("messages") and t.get("status") != "resolved")
    needs_reply = sum(
        1
        for t in threads.values()
        if t.get("messages") and t.get("status") != "resolved" and t["messages"][-1].get("author") == "human"
    )
    return {
        "id": slug,
        "dir": str(sdir),
        "board": board,
        "sections": sections,
        "comments": comments,
        "votes": votes,
        "state": state,
        "summary": {
            "sectionsCount": len(sections),
            "totalProposals": 0,
            "decidedProposals": len(votes.get("votes", {})),
            "openThreads": open_threads,
            "needsReplyThreads": needs_reply,
        },
    }


def list_sessions(root: Path, requested_lang: str | None = None) -> list[dict]:
    if not root.exists():
        return []
    out = []
    for entry in sorted(root.iterdir(), key=lambda p: p.name):
        if not entry.is_dir() or entry.name.startswith(".") or not valid_slug(entry.name):
            continue
        if not ((entry / "board.json").exists() or (entry / "sections").exists()):
            continue
        try:
            full = load_session(root, entry.name, requested_lang)
            out.append(
                {
                    "id": full["id"],
                    "title": full["board"].get("title", full["id"]),
                    "subtitle": full["board"].get("subtitle", ""),
                    "mode": full["board"].get("mode", "architecture"),
                    "lang": full["board"].get("lang"),
                    "locales": full["board"].get("locales"),
                    "createdAt": full["board"].get("createdAt"),
                    "summary": full["summary"],
                }
            )
        except Exception:
            pass
    return out


def make_handler(root: Path, port_ref: dict):
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, fmt, *args):
            pass

        def send_json(self, code: int, data):
            body = json.dumps(data, ensure_ascii=False).encode("utf-8")
            self.send_response(code)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def check_origin(self) -> bool:
            origin = self.headers.get("Origin")
            if not origin:
                return True
            return bool(LOCAL_ORIGIN_RE.match(origin))

        def read_body(self) -> dict:
            length = int(self.headers.get("Content-Length", "0"))
            if length > 2 * 1024 * 1024:
                raise ValueError("Payload too large")
            raw = self.rfile.read(length).decode("utf-8") if length else ""
            return json.loads(raw) if raw.strip() else {}

        def do_GET(self):
            parsed = urlparse(self.path)
            pathname = unquote(parsed.path)

            if pathname == "/api/health":
                return self.send_json(
                    200,
                    {
                        "ok": True,
                        "pid": os.getpid(),
                        "host": "127.0.0.1",
                        "port": port_ref["port"],
                        "root": str(root),
                        "sessionsCount": len(list_sessions(root)),
                    },
                )

            if pathname == "/api/events":
                self.send_response(200)
                self.send_header("Content-Type", "text/event-stream; charset=utf-8")
                self.send_header("Cache-Control", "no-cache")
                self.end_headers()
                try:
                    self.wfile.write(f'event: connected\ndata: {{"ok":true,"ts":{int(time.time()*1000)}}}\n\n'.encode())
                    self.wfile.flush()
                    while True:
                        time.sleep(2.5)
                        self.wfile.write(f'event: change\ndata: {{"ts":{int(time.time()*1000)}}}\n\n'.encode())
                        self.wfile.flush()
                except Exception:
                    return

            if pathname == "/api/sessions":
                qlang = (parse_qs(parsed.query).get("lang") or [None])[0]
                return self.send_json(200, {"root": str(root), "sessions": list_sessions(root, qlang)})

            m = re.match(r"^/api/sessions/([^/]+)(/.*)?$", pathname)
            if m:
                slug, sub = m.group(1), m.group(2) or ""
                if not valid_slug(slug):
                    return self.send_json(400, {"error": "Invalid session id"})
                try:
                    if sub in ("", "/"):
                        qlang = (parse_qs(parsed.query).get("lang") or [None])[0]
                        return self.send_json(200, load_session(root, slug, qlang))
                    if sub.startswith("/files/"):
                        rel = sub[len("/files/") :]
                        sdir = (root / slug).resolve()
                        fpath = (sdir / rel).resolve()
                        ext = fpath.suffix.lower()
                        if not str(fpath).startswith(str(sdir) + os.sep) or ext not in SESSION_MEDIA_EXTS or not fpath.exists():
                            self.send_response(404)
                            self.end_headers()
                            return
                        content = fpath.read_bytes()
                        self.send_response(200)
                        self.send_header("Content-Type", MIME.get(ext, "application/octet-stream"))
                        self.send_header("Cache-Control", "no-cache")
                        self.send_header("Content-Length", str(len(content)))
                        self.end_headers()
                        self.wfile.write(content)
                        return
                except FileNotFoundError:
                    return self.send_json(404, {"error": "Session not found"})
                return self.send_json(404, {"error": "Unknown route"})

            if pathname.startswith("/assets/"):
                rel = pathname[len("/assets/") :]
                fpath = (ASSETS_DIR / rel).resolve()
                if not str(fpath).startswith(str(ASSETS_DIR) + os.sep) or not fpath.exists():
                    self.send_response(404)
                    self.end_headers()
                    return
                content = fpath.read_bytes()
                self.send_response(200)
                self.send_header("Content-Type", MIME.get(fpath.suffix.lower(), "application/octet-stream"))
                self.send_header("Cache-Control", "no-cache")
                self.send_header("Content-Length", str(len(content)))
                self.end_headers()
                self.wfile.write(content)
                return

            index_bytes = (ASSETS_DIR / "index.html").read_bytes()
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(index_bytes)))
            self.end_headers()
            self.wfile.write(index_bytes)

        def do_POST(self):
            if not self.check_origin():
                return self.send_json(403, {"error": "Cross-origin write rejected"})
            pathname = unquote(urlparse(self.path).path)
            m = re.match(r"^/api/sessions/([^/]+)(/.*)$", pathname)
            if not m or not valid_slug(m.group(1)):
                return self.send_json(404, {"error": "Not found"})
            slug, sub = m.group(1), m.group(2)
            sdir = (root / slug).resolve()
            if not sdir.exists():
                return self.send_json(404, {"error": "Session not found"})
            body = self.read_body()

            if sub == "/comments":
                sec_id = body.get("sectionId")
                anchor_id = body.get("anchorId")
                text = (body.get("body") or "").strip()
                if not sec_id or not anchor_id or not text:
                    return self.send_json(400, {"error": "Missing fields"})
                cpath = sdir / "comments.json"
                data = read_json(cpath, {"version": 1, "threads": {}})
                key = f"{sec_id}::{anchor_id}"
                thread = data["threads"].get(
                    key,
                    {
                        "sectionId": sec_id,
                        "anchorId": anchor_id,
                        "anchorLabel": body.get("anchorLabel") or anchor_id,
                        "status": "open",
                        "messages": [],
                    },
                )
                thread["status"] = "open"
                msg = {
                    "id": f"m_{int(time.time()*1000)}_{secrets.token_hex(3)}",
                    "author": "agent" if body.get("author") == "agent" else "human",
                    "body": text,
                    "createdAt": now_iso(),
                }
                thread["messages"].append(msg)
                data["threads"][key] = thread
                write_json_atomic(cpath, data)
                return self.send_json(201, {"threadKey": key, "thread": thread, "message": msg})

            if sub == "/votes":
                prop_id = body.get("proposalId")
                selected = body.get("selected")
                if not prop_id or not isinstance(selected, list):
                    return self.send_json(400, {"error": "Missing fields"})
                vpath = sdir / "votes.json"
                data = read_json(vpath, {"version": 1, "votes": {}})
                clean = [str(x).strip() for x in selected if str(x).strip()]
                if not clean:
                    data["votes"].pop(prop_id, None)
                else:
                    data["votes"][prop_id] = {
                        "sectionId": body.get("sectionId", ""),
                        "selected": clean,
                        "updatedAt": now_iso(),
                    }
                write_json_atomic(vpath, data)
                return self.send_json(200, {"ok": True, "proposalId": prop_id})

            if sub == "/state":
                sec_id = body.get("sectionId")
                status = body.get("status")
                if not sec_id or status not in ("draft", "ready", "reviewed", "revised", "approved"):
                    return self.send_json(400, {"error": "Invalid state"})
                spath = sdir / "state.json"
                data = read_json(spath, {"version": 1, "sections": {}})
                prev = data["sections"].get(sec_id, {"revision": 1})
                data["sections"][sec_id] = {**prev, "status": status, "updatedAt": now_iso()}
                write_json_atomic(spath, data)
                return self.send_json(200, {"ok": True})

            return self.send_json(404, {"error": "Unknown route"})

        def do_PATCH(self):
            if not self.check_origin():
                return self.send_json(403, {"error": "Cross-origin write rejected"})
            pathname = unquote(urlparse(self.path).path)
            m = re.match(r"^/api/sessions/([^/]+)/comments$", pathname)
            if not m or not valid_slug(m.group(1)):
                return self.send_json(404, {"error": "Not found"})
            sdir = (root / m.group(1)).resolve()
            body = self.read_body()
            tkey = body.get("threadKey")
            cpath = sdir / "comments.json"
            data = read_json(cpath, {"version": 1, "threads": {}})
            thread = data.get("threads", {}).get(tkey)
            if not thread:
                return self.send_json(404, {"error": "Thread not found"})
            if body.get("status") in ("open", "resolved"):
                thread["status"] = body["status"]
            if body.get("deleteMessageId"):
                thread["messages"] = [x for x in thread["messages"] if x.get("id") != body["deleteMessageId"]]
                if not thread["messages"]:
                    data["threads"].pop(tkey, None)
            write_json_atomic(cpath, data)
            return self.send_json(200, {"ok": True})

    return Handler


def main():
    parser = argparse.ArgumentParser(description="Review Board local server (Python fallback)")
    parser.add_argument("--root", default=os.environ.get("REVIEW_BOARD_ROOT", ".review-board"))
    parser.add_argument("--port", type=int, default=int(os.environ.get("REVIEW_BOARD_PORT", "4789")))
    args = parser.parse_args()

    root = Path(args.root).resolve()
    root.mkdir(parents=True, exist_ok=True)
    port_ref = {"port": args.port}

    httpd = None
    for offset in range(25):
        try:
            port_ref["port"] = args.port + offset
            httpd = ThreadingHTTPServer(("127.0.0.1", port_ref["port"]), make_handler(root, port_ref))
            break
        except OSError:
            continue

    if httpd is None:
        print("Failed to bind local port", file=sys.stderr)
        sys.exit(1)

    url = f"http://127.0.0.1:{port_ref['port']}"
    meta_path = root / ".server.json"
    write_json_atomic(
        meta_path,
        {"pid": os.getpid(), "host": "127.0.0.1", "port": port_ref["port"], "url": url, "root": str(root), "startedAt": now_iso()},
    )
    print(f"Review Board (Python) listening at {url} (root: {root})", flush=True)
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        httpd.server_close()
        if meta_path.exists():
            try:
                meta_path.unlink()
            except Exception:
                pass


if __name__ == "__main__":
    main()
