"""End-to-end Compose check using a dedicated, disposable project and volume."""
import json
import os
import secrets
import subprocess
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def main():
    project = "chalkline-check-" + secrets.token_hex(6)
    env = dict(os.environ, PORT="0", BIND_ADDRESS="127.0.0.1", CREATE_KEY="", PUBLIC_URL="")
    def compose(*args, capture=False):
        return subprocess.check_output(["docker","compose","-p",project,*args], cwd=ROOT, env=env, text=True).strip()
    def request(base, path, payload=None, token=None):
        headers={"Content-Type":"application/json"}
        if token:
            headers["Authorization"]="Bearer "+token
        req=urllib.request.Request(base+path, headers=headers, data=json.dumps(payload).encode() if payload else None)
        with urllib.request.urlopen(req,timeout=4) as resp:
            return json.load(resp)
    def wait():
        base="http://"+compose("port","chalkline","8765")
        for _ in range(45):
            try:
                request(base,"/api/status")
                return base
            except OSError:
                time.sleep(1)
        raise RuntimeError("Container did not become ready")
    compose("config","--quiet")
    try:
        compose("up","--build","-d")
        base=wait()
        room=request(base,"/api/rooms",{"changes":[{"key":"title","value":"Compose persistence check"}]})
        compose("up","-d","--force-recreate")
        base=wait()
        for role in ("edit","view"):
            data=request(base,"/api/rooms/"+room["id"],token=room[role])
            assert data["role"]==role and data["changes"][0]["value"]=="Compose persistence check"
        print("Compose build, launch, recreation and persistence passed.")
    finally:
        compose("down","--volumes")


if __name__=="__main__":
    main()

