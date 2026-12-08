import json
import os
import sqlite3
import subprocess
import sys
import tempfile
import unittest
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class RestoreTest(unittest.TestCase):
    def test_live_snapshot_new_host(self):
        with tempfile.TemporaryDirectory() as tmp:
            base=Path(tmp)
            def start(folder,port):
                env=dict(os.environ,DATA_DIR=str(folder),HOST="127.0.0.1",PORT=str(port),PUBLIC_URL="https://workshop.example/board/",CREATE_KEY="")
                proc=subprocess.Popen([sys.executable,str(ROOT/"server.py")],env=env,stdout=subprocess.PIPE,text=True)
                url=proc.stdout.readline().strip().split()[-1]
                self.addCleanup(proc.stdout.close)
                self.addCleanup(proc.wait,5)
                self.addCleanup(proc.terminate)
                return proc,url
            def api(path,body=None,token=None):
                req=urllib.request.Request(url+path,headers={"Content-Type":"application/json","Authorization":"Bearer "+(token or "")},data=json.dumps(body).encode() if body else None)
                with urllib.request.urlopen(req) as response:return json.load(response)
            def manage(*args,success=True):
                p=subprocess.run([sys.executable,str(ROOT/"maintenance.py"),*map(str,args)],capture_output=True,text=True)
                self.assertEqual(p.returncode==0,success,p.stderr)
            first,url=start(base/"first",0)
            port=url.rsplit(":",1)[1]
            self.assertEqual(api("/api/status")["publicUrl"],"https://workshop.example/board/")
            room=api("/api/rooms",{"changes":[{"key":"title","value":"Workbench lamp"}]})
            path="/api/rooms/"+room["id"]
            edit={"batch":"edit1","changes":[{"key":"title","value":"Lamp revision B"}]}
            api(path,edit,room["edit"])
            snapshot=base/"backup.sqlite3"
            manage("backup",snapshot,"--data-dir",base/"first")
            manage("backup",snapshot,"--data-dir",base/"first",success=False)
            first.terminate();first.wait(timeout=5)
            manage("restore",snapshot,"--data-dir",base/"restored")
            manage("restore",snapshot,"--data-dir",base/"restored",success=False)
            second,restored=start(base/"restored",port)
            self.assertEqual(restored,url)
            self.assertEqual(api(path,token=room["view"])["changes"][0]["value"],"Lamp revision B")
            api(path,edit,room["edit"])
            self.assertEqual(api(path,token=room["edit"])["rev"],2)
            bad=base/"wrong.sqlite3"
            with sqlite3.connect(bad) as db:db.execute("CREATE TABLE unrelated (id INTEGER)")
            manage("restore",bad,"--data-dir",base/"wrong",success=False)
            self.assertFalse((base/"wrong"/"chalkline.sqlite3").exists())

