"""Chalkline's single-process board host. Requires Python 3.10+."""
import datetime
import hashlib
import hmac
import json
import math
import mimetypes
import os
import re
import secrets
import socket
import shutil
import subprocess
import ipaddress
import sqlite3
import time
from contextlib import closing
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

PUBLIC = Path(__file__).resolve().parent / "public"
DATA = Path(os.environ.get("DATA_DIR", Path(__file__).resolve().parent / "data"))
DATABASE = DATA / "chalkline.sqlite3"
MAX_BODY = 20 * 1024 * 1024
MAX_ITEMS = 2500
MAX_LAYERS = 64
ID = re.compile(r"[A-Za-z0-9_-]{1,80}\Z")
COLORS = re.compile(r"#[0-9a-fA-F]{6}\Z")
SHAPES = {shape["id"]: shape for shape in json.loads((PUBLIC / "symbols.json").read_text(encoding="utf-8"))}
ANCHORS = {"top", "right", "bottom", "left"} | {"pin-" + pin for shape in SHAPES.values() for pin in shape["ports"]}
CONNECTORS = {"arrow", "wire", "generalization", "realization", "dependency", "aggregation", "composition", "call", "async", "reply", "dimension", "horizontal", "vertical", "leader", "signal", "shield", "balloon"}
KINDS = {"symbol", "stroke", "marker", "note", "text", "rect", "ellipse", "arrow", "image", "lamp"}
ROOM = re.compile(r"/api/rooms/([a-f0-9]{24})(/focus)?\Z")
MIME = {".mjs": "text/javascript", ".js": "text/javascript", ".wasm": "application/wasm"}


def configured_url():
    raw = os.getenv("PUBLIC_URL", "").strip()
    if raw:
        url = urlsplit(raw)
        if url.scheme not in ("http","https") or not url.hostname or url.username or url.password or url.query or url.fragment or "\\" in raw:
            raise ValueError("PUBLIC_URL must be an HTTP(S) site address without credentials, query or fragment.")
        _ = url.port
    return raw.rstrip("/") + "/" if raw else ""


def invite_bases(server, client):
    public = configured_url()
    if public:
        return [public]
    if os.getenv("CHALKLINE_CONTAINER") or not ipaddress.ip_address(client).is_loopback:
        return []
    host, port = server.server_address[:2]
    if host != "0.0.0.0":
        return []
    if hasattr(server, "lan_bases"):
        return server.lan_bases
    try:
        addresses = {row[4][0] for row in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET)}
    except OSError:
        addresses = set()
    command = ["ip", "-o", "-4", "addr", "show", "up"] if shutil.which("ip") else ["ifconfig"]
    if shutil.which(command[0]):
        try:
            interfaces = subprocess.run(command, capture_output=True, text=True, timeout=2)
            addresses.update(re.findall(r"\binet\s+(\d+\.\d+\.\d+\.\d+)",interfaces.stdout))
        except (OSError, subprocess.TimeoutExpired):
            pass
    # A hostname can resolve to VPN or container addresses absent from this listener.
    bases = []
    for address in sorted(addresses):
        ip = ipaddress.ip_address(address)
        if ip.is_loopback or ip.is_unspecified:
            continue
        try:
            with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as probe:
                probe.bind((address, 0))
        except OSError:
            continue
        bases.append(f"http://{address}:{port}/")
    server.lan_bases = bases
    return bases


class Problem(Exception):
    def __init__(self, code, message):
        self.code = code
        super().__init__(message)


def digest(text):
    return hashlib.sha256(text.encode()).hexdigest()


def db():
    connection = sqlite3.connect(DATABASE, timeout=10)
    connection.row_factory = sqlite3.Row
    return connection


def init():
    DATA.mkdir(parents=True, exist_ok=True)
    with closing(db()) as conn:
        conn.execute("PRAGMA journal_mode=WAL")
        conn.executescript("""
            CREATE TABLE IF NOT EXISTS rooms (
                id TEXT PRIMARY KEY, edit TEXT, view TEXT, rev INTEGER DEFAULT 0,
                focus TEXT, focus_time REAL DEFAULT 0
            );
            CREATE TABLE IF NOT EXISTS entries (
                room TEXT, key TEXT, body TEXT, rev INTEGER, PRIMARY KEY (room,key)
            );
            CREATE TABLE IF NOT EXISTS receipts (
                room TEXT, batch TEXT, PRIMARY KEY (room,batch)
            );
        """)


def require(ok, message):
    if not ok:
        raise Problem(400, message)


def finite(value, low=-10**7, high=10**7):
    return type(value) in (int, float) and math.isfinite(value) and low <= value <= high


def check_chart(spec, rows):
    chart = spec["chart"]
    kind = chart["type"]
    minimum, maximum, limit = chart["limits"]
    require(isinstance(rows, list) and 2 <= len(rows) <= limit + 1, "Invalid chart row count.")
    header = rows[0]
    require(isinstance(header, list) and minimum <= len(header) <= maximum and
            all(isinstance(v, str) and v.strip() and len(v) <= 100 for v in header), "Invalid chart headings.")
    populated = False
    for row in rows[1:]:
        require(isinstance(row, list) and len(row) == len(header), "Invalid chart row width.")
        for j, value in enumerate(row):
            roles = chart.get("roles")
            role = roles[j + int(bool(chart.get("optionalGroup")) and len(header) == minimum)] if roles else ("text" if kind == "table" or (j == 0 and kind != "scatter") else "number")
            if role != "number":
                if role == "date":
                    try:
                        require(isinstance(value, str) and re.fullmatch(r"\d{4}-\d{2}-\d{2}", value), "Invalid date.")
                        datetime.date.fromisoformat(value)
                    except ValueError:
                        raise Problem(400, "Invalid date.")
                require(isinstance(value, str) and len(value) <= 160 and
                        (kind == "table" or value.strip()), "Invalid chart text.")
                continue
            required = bool(roles) or j == 0 or kind in ("waterfall", "pie", "donut") or (kind == "kpi" and j == 1)
            if value is None and not required:
                continue
            require(finite(value, -10**12, 10**12), "Invalid chart value.")
            require(kind not in ("pie", "donut", "burndown") or value >= 0, "Invalid negative chart value.")
            populated = True
        if kind == "bullet":
            require(row[3] < row[6] and row[3] <= row[4] <= row[5] <= row[6], "Invalid bullet scale.")
        if kind == "gauge":
            require(row[3] < row[4], "Invalid gauge scale.")
        if kind == "gantt":
            require(row[1] <= row[2], "Invalid date range.")
        if kind == "map":
            require(abs(row[1]) <= 90 and abs(row[2]) <= 180, "Invalid coordinates.")
        if kind in ("map", "funnel", "pareto", "treemap"):
            require(row[-1] >= 0, "Invalid magnitude.")
    require(chart.get("roles") or kind == "table" or populated, "Chart needs a measured value.")


def known_anchor(side):
    if not isinstance(side, str):
        return False
    if side in ANCHORS or re.fullmatch(r"pin-user-[A-Za-z0-9_-]{1,22}", side):
        return True
    match = re.fullmatch(r"at-(\d{1,4})-(\d{1,4})", side)
    return bool(match and all(int(n) <= 1000 for n in match.groups()))


def chart_options(chart, options, rows):
    menus = {k: values for k, _, values in chart.get("options", [])}
    menus["format"] = ["Number", "Currency", "Percent", "Units"]
    extra = {"slicer": ["selected", "selectedValues", "states"], "gauge": ["warning","critical"], "histogram": ["binWidth", "edges"], "control": ["lowerSpec", "upperSpec"], "tree": ["branch"]}
    allowed = {"filterGroup", "unit", "seriesFormats", *menus, *extra.get(chart["type"], [])}
    require(isinstance(options, dict) and all(k in allowed and isinstance(v, str) and len(v) <= (18000 if k == "selectedValues" else 512) and (k not in menus or v in menus[k]) for k, v in options.items()), "Invalid chart setting.")
    try:
        if options.get("selectedValues"):
            selected = json.loads(options["selectedValues"])
            require(isinstance(selected,list) and len(selected) <= 100 and all(isinstance(v,str) and len(v)<=160 for v in selected), "Invalid filter selection.")
        if chart["type"] == "gauge":
            lo, hi = rows[1][3:5]
            warning = float(options["warning"]) if options.get("warning") else lo
            critical = float(options["critical"]) if options.get("critical") else hi
            require(lo <= warning <= critical <= hi, "Invalid gauge thresholds.")
        if chart["type"] == "histogram":
            values = [r[0] for r in rows[1:]]
            if options.get("edges", "").strip():
                edges = [float(n) for n in options["edges"].split(",")]
                require(2 <= len(edges) <= 65 and all(math.isfinite(n) for n in edges) and all(b > a for a, b in zip(edges, edges[1:])) and edges[0] <= min(values) and edges[-1] >= max(values), "Invalid histogram edges.")
            elif options.get("binWidth"):
                w = float(options["binWidth"])
                require(math.isfinite(w) and w > 0 and (max(values)-min(values))/w <= 64, "Invalid bin width.")
        if chart["type"] == "control":
            lo = float(options["lowerSpec"]) if options.get("lowerSpec") else -math.inf
            hi = float(options["upperSpec"]) if options.get("upperSpec") else math.inf
            require(lo <= hi and (not options.get("lowerSpec") or math.isfinite(lo)) and (not options.get("upperSpec") or math.isfinite(hi)), "Invalid specification limits.")
    except (OverflowError, ValueError):
        raise Problem(400, "Invalid numeric chart setting.")


def checked(change):
    require(isinstance(change, dict), "Invalid change.")
    key, obj = change.get("key"), change.get("value")
    if isinstance(key, str) and key.startswith("layer:"):
        layer_id = key[6:]
        require(ID.fullmatch(layer_id) and isinstance(obj, dict) and obj.get("id") == layer_id, "Invalid layer ID.")
        require(isinstance(obj.get("name"), str) and 0 < len(obj["name"].strip()) and len(obj["name"]) <= 64, "Invalid layer name.")
        order = obj.get("order")
        require(type(order) is int and 0 <= order <= 2**53-1 and (order == 0) == (layer_id == "base"), "Invalid layer order.")
        require(all(type(obj.get(k)) is bool for k in ("visible", "locked")), "Invalid layer settings.")
        return key, json.dumps(obj, separators=(",", ":"), ensure_ascii=False)
    require(isinstance(key, str) and ID.fullmatch(key), "Invalid object ID.")
    if key == "title":
        require(isinstance(obj, str) and 0 < len(obj.strip()) <= 180, "Invalid board title.")
    elif obj is not None:
        require(isinstance(obj, dict) and obj.get("id") == key and obj.get("kind") in KINDS, "Unknown board object.")
        require(all(finite(obj.get(k)) for k in ("x", "y")) and all(finite(obj.get(k), 0.01, 10**7) for k in ("w", "h")), "Invalid object dimensions.")
        require(finite(obj.get("z"), 0, 10**15) and bool(COLORS.fullmatch(str(obj.get("color")))), "Invalid object style.")
        require(finite(obj.get("weight", 3), .1, 160), "Invalid line width.")
        kind = obj["kind"]
        can_fill = kind in ("rect", "ellipse", "symbol", "note") or (kind == "arrow" and obj.get("connector") in ("aggregation", "composition", "generalization", "realization", "call", "balloon"))
        if "fillColor" in obj:
            color = obj["fillColor"]
            require(can_fill and isinstance(color, str) and (color == "none" or COLORS.fullmatch(color)), "Invalid fill color.")
        if "fillOpacity" in obj:
            require(can_fill and finite(obj["fillOpacity"], 0, 1), "Invalid fill opacity.")
        if "strokeOpacity" in obj:
            require(kind in ("stroke", "marker", "rect", "ellipse") and finite(obj["strokeOpacity"], 0, 1), "Invalid ink opacity.")
        if "outlineColor" in obj:
            require(kind in ("note", "symbol") and isinstance(obj["outlineColor"], str) and COLORS.fullmatch(obj["outlineColor"]), "Invalid outline color.")
        if obj["kind"] == "symbol":
            symbol_id = obj.get("symbolId")
            require(isinstance(symbol_id, str) and symbol_id in SHAPES, "Unknown library shape.")
            labels = obj.get("labels")
            require(isinstance(labels, list) and len(labels) == len(SHAPES[symbol_id]["fields"]) and
                    all(isinstance(label, str) and len(label) <= 512 for label in labels), "Invalid shape labels.")
            spec = SHAPES[symbol_id]
            if "chart" in spec:
                require(len(labels[0]) <= 120, "Invalid chart title.")
                check_chart(spec, obj.get("chartData"))
                chart_options(spec["chart"], obj.get("chartOptions", {}), obj["chartData"])
            else:
                require("chartData" not in obj, "Chart data requires a dashboard chart.")
            if spec.get("pins"):
                ids = set()
                for value in labels[1:3]:
                    lines = [v.split(None, 1)[0] for v in value.splitlines() if v.strip()]
                    require(len(lines) <= 24, "Too many pins.")
                    for pin in lines:
                        require(re.fullmatch(r"[A-Za-z0-9_-]{1,22}", pin) and pin not in ids, "Invalid or repeated pin ID.")
                        ids.add(pin)
            if spec.get("dynamic") == "load":
                try:
                    require(all(math.isfinite(float(v)) for v in labels[:2]), "Invalid load intensity.")
                except ValueError:
                    raise Problem(400, "Invalid load intensity.")
            turns = obj.get("turns", 0)
            require(type(turns) is int and 0 <= turns <= 3, "Invalid shape rotation.")
        if "lineJumps" in obj:
            require(obj["kind"] == "arrow" and type(obj["lineJumps"]) is bool, "Invalid crossing style.")
        if "measurement" in obj:
            m = obj["measurement"]
            require(obj["kind"] == "arrow" and isinstance(m, dict) and finite(m.get("scale"), 1e-12, 1e12) and isinstance(m.get("unit"), str) and len(m["unit"]) <= 20, "Invalid calibration.")
        if "deviceId" in obj:
            require(obj["kind"] == "symbol" and isinstance(obj["deviceId"], str) and ID.fullmatch(obj["deviceId"]), "Invalid device tag link.")
        if "edgeLabels" in obj:
            labels = obj["edgeLabels"]
            require(obj["kind"] == "arrow" and isinstance(labels, list) and len(labels) == 3 and all(isinstance(v,str) and len(v) <= 120 for v in labels), "Invalid connector labels.")
        if "connector" in obj:
            require(obj["kind"] == "arrow" and obj["connector"] in CONNECTORS, "Invalid connector style.")
        if "layerId" in obj:
            require(isinstance(obj["layerId"], str) and ID.fullmatch(obj["layerId"]), "Invalid object layer.")
        if "locked" in obj:
            require(type(obj["locked"]) is bool, "Invalid lock flag.")
        if "group" in obj:
            require(isinstance(obj["group"],str) and ID.fullmatch(obj["group"]), "Invalid group ID.")
        if "anchors" in obj:
            anchors=obj["anchors"]
            require(obj["kind"]=="arrow" and isinstance(anchors,dict) and 1<=len(anchors)<=2, "Invalid arrow anchors.")
            for end, link in anchors.items():
                require(end in ("start","end") and isinstance(link,dict) and isinstance(link.get("id"),str) and ID.fullmatch(link["id"]) and link["id"] not in (key,"title") and known_anchor(link.get("side")), "Invalid arrow endpoint.")
        kind = obj["kind"]
        if kind in ("text", "note"):
            require(isinstance(obj.get("text"), str) and len(obj["text"]) <= 8192, "Invalid note text.")
        if kind in ("stroke", "marker", "arrow"):
            pts = obj.get("points")
            require(isinstance(pts, list) and 1 <= len(pts) <= 8192 and all(isinstance(p, list) and len(p) == 2 and all(finite(v, 0, 1) for v in p) for p in pts), "Invalid drawing points.")
        if kind == "image":
            src = obj.get("src")
            require(isinstance(src, str) and len(src) <= 5_000_000 and bool(re.fullmatch(r"data:image/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+", src)), "Invalid embedded image.")
    return key, json.dumps(obj, separators=(",", ":"), ensure_ascii=False)


def apply(conn, room, rev, changes):
    require(isinstance(changes, list) and 0 < len(changes) <= MAX_ITEMS + MAX_LAYERS + 1, "Too many objects in one edit.")
    for change in changes:
        key, body = checked(change)
        conn.execute("INSERT OR REPLACE INTO entries VALUES(?,?,?,?)", (room, key, body, rev))
    size, count = conn.execute("SELECT SUM(length(CAST(body AS BLOB))),count(*) FROM entries WHERE room=? AND body!='null'", (room,)).fetchone()
    layer_ids = {row[0][6:] for row in conn.execute(
        "SELECT key FROM entries WHERE room=? AND key LIKE 'layer:%'", (room,))}
    # A legacy room has an implicit base until its first layer edit.
    if len(layer_ids | {"base"}) > MAX_LAYERS or count - len(layer_ids) > MAX_ITEMS + 1 or size > MAX_BODY - 8192:
        raise Problem(413, "Shared board is full. Export a backup or use a smaller board.")
    for change in changes:
        item = change.get("value")
        if isinstance(item, dict) and "kind" in item:
            require(item.get("layerId", "base") in layer_ids | {"base"}, "Object refers to an unknown layer.")
    conn.execute("UPDATE rooms SET rev=? WHERE id=?", (rev, room))


class Handler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):
        pass  # Board URLs and credentials stay out of access logs.

    def respond(self, status, data=b"", mime="application/json", cache="no-store"):
        if not isinstance(data, bytes):
            data = json.dumps(data, separators=(",", ":"), ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", cache)
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(data)

    def handle_request(self, method):
        try:
            parsed = urlsplit(self.path)
            path = parsed.path
            if method == "GET" and path == "/api/status":
                return self.respond(200, {"version": "1.10.1", "keyRequired": bool(os.getenv("CREATE_KEY")), "publicUrl": configured_url(), "inviteBases": invite_bases(self.server, self.client_address[0])})
            if method == "GET" and not path.startswith("/api/"):
                target = (PUBLIC / (path.lstrip("/") or "index.html")).resolve()
                if not target.is_relative_to(PUBLIC) or not target.is_file():
                    raise Problem(404, "File unavailable.")
                mime = MIME.get(target.suffix) or mimetypes.guess_type(str(target))[0] or "application/octet-stream"
                return self.respond(200, target.read_bytes(), mime, "no-cache")
            payload = None
            if method == "POST":
                origin = self.headers.get("Origin")
                if origin and urlsplit(origin).netloc != self.headers.get("Host"):
                    raise Problem(403, "Cross-origin request refused.")
                require(self.headers.get_content_type() == "application/json", "Use a JSON body.")
                size = int(self.headers.get("Content-Length", "0"))
                if not 0 < size <= MAX_BODY:
                    raise Problem(413, "Request exceeds the 20 MiB limit.")
                payload = json.loads(self.rfile.read(size))
                require(isinstance(payload, dict), "Expected a JSON object.")
            with closing(db()) as conn, conn:
                if method == "POST" and path == "/api/rooms":
                    configured = os.getenv("CREATE_KEY", "")
                    if configured and not hmac.compare_digest(digest(self.headers.get("X-Create-Key", "")), digest(configured)):
                        raise Problem(403, "The host creation key is incorrect.")
                    room, edit, view = secrets.token_hex(12), secrets.token_urlsafe(32), secrets.token_urlsafe(32)
                    conn.execute("INSERT INTO rooms(id,edit,view) VALUES(?,?,?)", (room, digest(edit), digest(view)))
                    changes = payload.get("changes")
                    require(isinstance(changes, list) and any(isinstance(c, dict) and c.get("key") == "title" for c in changes), "Board needs a title.")
                    apply(conn, room, 1, changes)
                    conn.commit()
                    return self.respond(201, {"id": room, "edit": edit, "view": view, "rev": 1})
                match = ROOM.fullmatch(path)
                if not match:
                    raise Problem(404, "Unknown route.")
                room, focus = match.groups()
                conn.execute("BEGIN IMMEDIATE" if method == "POST" else "BEGIN")
                row = conn.execute("SELECT * FROM rooms WHERE id=?", (room,)).fetchone()
                token = digest(self.headers.get("Authorization", "").removeprefix("Bearer "))
                role = "edit" if row and hmac.compare_digest(row["edit"], token) else "view" if row and hmac.compare_digest(row["view"], token) else None
                if not role:
                    raise Problem(403, "This board link is invalid.")
                if method == "GET":
                    since = int(parse_qs(parsed.query).get("since", ["-1"])[0])
                    changes = [{"key": e["key"], "value": json.loads(e["body"])} for e in conn.execute("SELECT key,body FROM entries WHERE room=? AND rev>?", (room, since))]
                    view = json.loads(row["focus"]) if row["focus"] and time.time()-row["focus_time"] < 8 else None
                    return self.respond(200, {"changes": changes, "rev": row["rev"], "role": role, "focus": view})
                if role != "edit":
                    raise Problem(403, "A view link is read-only.")
                if focus:
                    view = payload.get("focus")
                    require(view is None or (isinstance(view, dict) and all(finite(view.get(k)) for k in ("x","y")) and all(finite(view.get(k), 0.01, 10**8) for k in ("w","h"))), "Invalid presentation view.")
                    conn.execute("UPDATE rooms SET focus=?,focus_time=? WHERE id=?", (json.dumps(view), time.time(), room))
                else:
                    batch = payload.get("batch")
                    require(isinstance(batch, str) and ID.fullmatch(batch), "Invalid edit ID.")
                    inserted = conn.execute("INSERT OR IGNORE INTO receipts VALUES(?,?)", (room, batch)).rowcount
                    if inserted:
                        apply(conn, room, row["rev"] + 1, payload.get("changes"))
                conn.commit()
                self.respond(200, {"ok": True})
        except Problem as exc:
            self.respond(exc.code, {"error": str(exc)})
        except (ValueError, UnicodeError, TypeError, OverflowError, RecursionError):
            self.respond(400, {"error": "Invalid request data."})
        except sqlite3.Error:
            self.respond(503, {"error": "Storage unavailable. Check server disk space and retry."})
        except (ConnectionError, TimeoutError):
            pass

    def do_GET(self):
        self.handle_request("GET")

    def do_POST(self):
        self.handle_request("POST")


if __name__ == "__main__":
    configured_url()
    init()
    host = os.environ.get("HOST", "127.0.0.1")
    port = int(os.environ.get("PORT", "8765"))
    with ThreadingHTTPServer((host, port), Handler) as server:
        print(f"Chalkline v1.10.1 on http://{host}:{server.server_port}", flush=True)
        server.serve_forever()

