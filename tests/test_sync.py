"""Run from the project root with python3 -m unittest discover -s tests."""
import json
import os
import subprocess
import sys
import tempfile
import unittest
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class SharingTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.start()
        self.addCleanup(self.stop)

    def start(self):
        env = dict(os.environ, PORT="0", HOST="127.0.0.1", CREATE_KEY="workshop", DATA_DIR=self.tmp.name)
        self.proc = subprocess.Popen([sys.executable, str(ROOT / "server.py")], env=env, stdout=subprocess.PIPE, text=True)
        self.url = self.proc.stdout.readline().strip().split(" ")[-1]

    def stop(self):
        if self.proc.poll() is None:
            self.proc.terminate()
            self.proc.wait(timeout=10)
        self.proc.stdout.close()

    def request(self, route, body=None, token=None, key=None):
        headers = {"Content-Type": "application/json"}
        if token:
            headers["Authorization"] = "Bearer " + token
        if key:
            headers["X-Create-Key"] = key
        data = json.dumps(body).encode() if body is not None else None
        req = urllib.request.Request(self.url + route, headers=headers, data=data)
        try:
            with urllib.request.urlopen(req, timeout=10) as response:
                return response.status, json.load(response)
        except urllib.error.HTTPError as error:
            return error.code, json.load(error)

    def test_independent_layers_in_a_legacy_room(self):
        _, room = self.request("/api/rooms", {"changes": [{"key": "title", "value": "Review"}]}, key="workshop")
        path = "/api/rooms/" + room["id"]

        def add_layer(name):
            value = dict(id=name, name=name, order=1, visible=True, locked=False)
            changes = [{"key": "layer:" + name, "value": value}]
            return self.request(path, {"batch": name, "changes": changes}, room["edit"])[0]

        with ThreadPoolExecutor(max_workers=2) as pool:
            self.assertEqual(list(pool.map(add_layer, ["Markup", "Comments"])), [200, 200])
        obj = dict(id="sheet", kind="rect", x=0, y=0, w=10, h=10, z=0, color="#ffffff", layerId="Markup")
        batch = {"batch": "draw", "changes": [{"key": "sheet", "value": obj}]}
        self.assertEqual(self.request(path, batch, room["view"])[0], 403)
        self.assertEqual(self.request(path, batch, room["edit"])[0], 200)
        batch["batch"] = "badlayer"
        obj["layerId"] = "missing"
        self.assertEqual(self.request(path, batch, room["edit"])[0], 400)
        _, snapshot = self.request(path, token=room["view"])
        entries = {change["key"]: change["value"] for change in snapshot["changes"]}
        self.assertEqual(entries["sheet"]["layerId"], "Markup")
        self.assertEqual(set(entries), {"title", "layer:Markup", "layer:Comments", "sheet"})

    def test_shape_and_typed_connector_round_trip(self):
        shape = dict(id="amp", kind="symbol", symbolId="opamp", labels=["U1"], turns=1,
                     x=10, y=20, w=80, h=120, z=1, color="#243a31")
        line = dict(id="wire", kind="arrow", connector="wire", anchors={"end": {"id": "amp", "side": "pin-minus"}},
                    points=[[0, 0], [1, 1]], x=0, y=0, w=50, h=20, z=2, color="#243a31")
        changes = [{"key": "title", "value": "Amplifier"}, {"key": "amp", "value": shape}, {"key": "wire", "value": line}]
        status, room = self.request("/api/rooms", {"changes": changes}, key="workshop")
        self.assertEqual(status, 201)
        path = "/api/rooms/" + room["id"]
        received = {c["key"]: c["value"] for c in self.request(path, token=room["view"])[1]["changes"]}
        self.assertEqual(received["amp"], shape)
        self.assertEqual(received["wire"], line)
        invalid = dict(shape, symbolId="unknown")
        self.assertEqual(self.request(path, {"batch": "bad", "changes": [{"key": "amp", "value": invalid}]}, room["edit"])[0], 400)
        self.assertEqual(self.request(path, token=room["view"])[1]["rev"], 1)

    def test_dashboard_data_and_rejected_edit(self):
        values = [["Day", "Ideal", "Actual"], ["Mon", 10, 10], ["Tue", 5, None]]
        card = dict(id="sprint", kind="symbol", symbolId="bi-burndown", x=0, y=0, w=350, h=218,
                    color="#243a31", z=1, labels=["Sprint 12"], chartData=values)
        changes = [{"key": "title", "value": "Dashboard"}, {"key": "sprint", "value": card}]
        status, room = self.request("/api/rooms", {"changes": changes}, key="workshop")
        self.assertEqual(status, 201)
        path = "/api/rooms/" + room["id"]
        bad = dict(card, chartData=[values[0], ["Wed", -1, None]])
        batch = {"batch": "invalid", "changes": [{"key": "sprint", "value": bad}]}
        self.assertEqual(self.request(path, batch, room["edit"])[0], 400)
        snapshot = self.request(path, token=room["view"])[1]
        self.assertEqual(snapshot["rev"], 1)
        self.assertEqual(next(c["value"]["chartData"] for c in snapshot["changes"] if c["key"] == "sprint"), values)

    def test_round_trip(self):
        first = {"changes": [{"key": "title", "value": "Review"}]}
        self.assertEqual(self.request("/api/rooms", first)[0], 403)
        code, room = self.request("/api/rooms", first, key="workshop")
        self.assertEqual(code, 201)
        path = "/api/rooms/" + room["id"]
        self.assertEqual(self.request(path)[0], 403)
        def edit(key):
            obj = dict(id=key, kind="note", text=key, x=0, y=0, w=90, h=80, z=1, color="#ffffff")
            return {"batch": key, "changes": [{"key": key, "value": obj}]}
        with ThreadPoolExecutor(max_workers=2) as pool:
            statuses = list(pool.map(lambda k: self.request(path, edit(k), room["edit"])[0], ["one", "two"]))
        self.assertEqual(statuses, [200, 200])
        self.assertEqual(self.request(path, edit("three"), room["view"])[0], 403)
        self.assertEqual(self.request(path, edit("two"), room["edit"])[0], 200)
        code, received = self.request(path + "?since=1", token=room["view"])
        self.assertEqual(received["rev"], 3)
        self.assertEqual(sorted(c["key"] for c in received["changes"]), ["one", "two"])
        self.assertEqual(received["role"], "view")
        invalid = {"batch": "bad", "changes": [{"key": "one", "value": None}, {"key": "title", "value": ""}]}
        self.assertEqual(self.request(path, invalid, room["edit"])[0], 400)
        self.stop()
        self.start()
        code, snapshot = self.request(path, token=room["edit"])
        self.assertEqual(code, 200)
        self.assertEqual(snapshot["rev"], 3)
        self.assertEqual(len(snapshot["changes"]), 3)
        self.assertEqual(self.request(path, {"batch":"remove","changes":[{"key":"one","value":None}]}, room["edit"])[0], 200)
        self.assertEqual(self.request(path+"?since=3",token=room["view"])[1]["changes"], [{"key":"one","value":None}])


if __name__ == "__main__":
    unittest.main()

