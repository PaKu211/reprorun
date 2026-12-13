"""Run the built-in synthetic routing benchmark. Never accepts uploaded code or task data."""
import argparse
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import shlex
import subprocess
import urllib.request
import urllib.error
import uuid

from verify import verify

ROOT = Path(__file__).resolve().parent
API = "https://www.sandcovery.com/api/v1/sandboxes"


def python_runner():
    script = (ROOT / "dist/replay.js").read_text() + "\nconsole.log(JSON.stringify(replay(true)))"
    fixture = subprocess.check_output(["node", "-e", script], text=True, timeout=10)
    return (ROOT / "routing.py").read_text() + f"\nprint(json.dumps(run(**json.loads({fixture!r}))))"


def sandcovery(program):
    headers = {"Authorization": "Bearer " + os.environ["SANDCOVERY_API_KEY"],
               "Content-Type": "application/json"}

    def request(method, path="", body=None, extra=None):
        data = json.dumps(body).encode() if body is not None else None
        req = urllib.request.Request(API + path, data=data, headers={**headers, **(extra or {})}, method=method)
        try:
            with urllib.request.urlopen(req, timeout=100) as response:
                return json.loads(response.read()) if method != "DELETE" else None
        except urllib.error.HTTPError as exc:
            detail = "Check free pool capacity and Sandcovery configuration."
            raise RuntimeError(f"Sandcovery {method} {exc.code}: {detail}") from None

    created = request("POST", body={"slug": "sandcovery/2x4:cheapest", "ttl_seconds": 300},
                      extra={"Idempotency-Key": str(uuid.uuid4())})
    sid = created.get("id") or created.get("sandbox_id") or created.get("sandbox", {}).get("id")
    if not sid or not re.fullmatch(r"sbx_[a-zA-Z0-9_-]+", sid):
        raise ValueError("Missing sandbox ID. Check dashboard for cleanup.")
    try:
        result = request("POST", f"/{sid}/exec", {"command": "python3 -c " + shlex.quote(program),
                                                  "timeout_seconds": 30})
        if result.get("exit_code") != 0:
            raise RuntimeError("Routing experiment failed: "+str(result.get("stderr",""))[:180])
        return json.loads(result["stdout"])
    finally:
        request("DELETE", "/" + sid)


def boxlite_verify(rows):
    """BoxLite Cloud sync exec, using only the standard library."""
    url = "https://api.boxlite.ai/v1/boxes"
    name = "reprorun-" + uuid.uuid4().hex[:16]
    key = os.environ["BOXLITE_API_KEY"]

    def request(path, data=None):
        method = "POST" if data is not None else "DELETE"
        headers = {"Authorization": "Bearer " + key, "Content-Type": "application/json"}
        if not path:
            headers["Idempotency-Key"] = str(uuid.uuid4())
        req = urllib.request.Request(url + path, data=json.dumps(data).encode() if data is not None else None,
                                     headers=headers, method=method)
        try:
            with urllib.request.urlopen(req, timeout=120) as response:
                return json.loads(response.read()) if data is not None else None
        except urllib.error.HTTPError as exc:
            detail = "Check quota, permissions and BoxLite configuration."
            raise RuntimeError(f"BoxLite {method} {path} {exc.code}: {detail}") from None

    info = request("", dict(name=name, image="python:alpine", auto_stop=180, auto_delete=300,
                            detach=True, entrypoint=["sleep"], cmd=["180"]))
    box_id = info.get("id") or info.get("box_id") or name
    if not re.fullmatch(r"[a-zA-Z0-9_-]+", box_id):
        raise RuntimeError("Invalid ID for " + name)
    path = "/" + box_id
    try:
        code = (ROOT / "verify.py").read_text().split('if __name__ ==')[0]
        code += "\nprint(json.dumps(verify(json.loads(sys.argv[1]))))"
        result = request(path + "/exec", dict(command="python", args=["-c", code, json.dumps(rows)],
                                              sync=True, timeout_seconds=30))
        if result.get("exit_code") != 0 or result.get("stdout_truncated"):
            raise RuntimeError("Verifier failed. Check execution status and Python availability.")
        return json.loads(result["stdout"])
    finally:
        request(path + "?force=true")


def compare(run, checked):
    events = run["events"]
    expected = {(a, f"Q{i:02}") for a in "AB" for i in range(1, 26)}
    if len(events) != 50 or {(r["agent"], r["task_id"]) for r in events} != expected:
        return "HOLD"
    if any(r["status"] not in ("pass", "fail") for r in events):
        return "HOLD"
    failed = {a: sorted(r["task_id"] for r in events if r["agent"] == a and r["status"] == "fail") for a in "AB"}
    return "MATCH" if failed == checked else "HOLD"


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--sandcovery", action="store_true")
    parser.add_argument("--boxlite", action="store_true")
    parser.add_argument("--inject-disagreement", action="store_true")
    args = parser.parse_args()
    for flag, key in [(args.sandcovery, "SANDCOVERY_API_KEY"), (args.boxlite, "BOXLITE_API_KEY")]:
        if flag and not os.getenv(key):
            parser.error("Set " + key + " in the environment before running.")
    program = (ROOT / "dist/replay.js").read_text() + "\nconsole.log(JSON.stringify(replay()))"
    reference = json.loads(subprocess.check_output(["node", "-e", program], timeout=10))
    if args.sandcovery:
        program = python_runner()
        run = sandcovery(program)
    else:
        run = reference
    rows = run["predictions"]
    # Only relay records identical to the bundled local experiment to a second provider.
    if rows != reference["predictions"]:
        raise RuntimeError("HOLD: predictions diverged from the bundled local run")
    checked = boxlite_verify(rows) if args.boxlite else verify(rows)
    if args.inject_disagreement:
        run["events"][0]["status"] = "fail" if run["events"][0]["status"] == "pass" else "pass"
    status = compare(run, checked)
    record = dict(finished_utc=datetime.now(timezone.utc).isoformat(),
                  runner="Sandcovery" if args.sandcovery else "Node local",
                          verifier="BoxLite" if args.boxlite else "Python local",
                          program_sha256=hashlib.sha256(program.encode()).hexdigest(),
                          simulated_fault=args.inject_disagreement, mismatches=checked,
                          verification=status, benchmark=run)
    if args.sandcovery and args.boxlite:
        record["cleanup"] = "Both sandbox DELETE calls returned success"
        record["verifier_sha256"] = hashlib.sha256((ROOT / "verify.py").read_bytes()).hexdigest()
        folder = ROOT / "run-output"
        folder.mkdir(exist_ok=True)
        (folder / "verified-run.json").write_text(json.dumps(record, indent=2) + "\n")
    print(json.dumps(record, indent=2))
    if status != "MATCH":
        raise SystemExit(2)


if __name__ == "__main__":
    main()
