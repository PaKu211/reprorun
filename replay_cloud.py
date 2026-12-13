"""Run the built-in synthetic routing benchmark. Never accepts uploaded code or task data."""
import argparse
import asyncio
import hashlib
import json
import os
from pathlib import Path
import re
import shlex
import subprocess
import tempfile
import urllib.request
import uuid

from verify import verify

ROOT = Path(__file__).resolve().parent
API = "https://www.sandcovery.com/api/v1/sandboxes"


def sandcovery(program):
    headers = {"Authorization": "Bearer " + os.environ["SANDCOVERY_API_KEY"],
               "Content-Type": "application/json"}

    def request(method, path="", body=None, extra=None):
        data = json.dumps(body).encode() if body is not None else None
        req = urllib.request.Request(API + path, data=data, headers={**headers, **(extra or {})}, method=method)
        with urllib.request.urlopen(req, timeout=100) as response:
            return json.loads(response.read()) if method != "DELETE" else None

    created = request("POST", body={"slug": "sandcovery/2x4:cheapest", "ttl_seconds": 180,
                                    "image": "node:22-alpine"},
                      extra={"Idempotency-Key": str(uuid.uuid4())})
    sid = created.get("id") or created.get("sandbox_id") or created.get("sandbox", {}).get("id")
    if not sid or not re.fullmatch(r"sbx_[a-zA-Z0-9_-]+", sid):
        raise ValueError("Missing sandbox ID. Check dashboard for cleanup.")
    try:
        result = request("POST", f"/{sid}/exec", {"command": "node -e " + shlex.quote(program),
                                                  "timeout_seconds": 30})
        if result.get("exit_code") != 0:
            raise RuntimeError("Routing experiment failed")
        return json.loads(result["stdout"])
    finally:
        request("DELETE", "/" + sid)


async def boxlite_verify(rows):
    import boxlite
    name = "reprorun-" + uuid.uuid4().hex[:12]
    runtime = boxlite.Boxlite.rest(boxlite.BoxliteRestOptions(
        url="https://api.boxlite.ai",
        credential=boxlite.ApiKeyCredential(os.environ["BOXLITE_API_KEY"]),
    ))
    created = False
    try:
        box = await runtime.create(boxlite.BoxOptions(
            image="python:alpine", entrypoint=["sleep"], cmd=["180"],
            auto_stop=180, detach=True), name=name)
        created = True
        await box.start()
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "rows.json"
            path.write_text(json.dumps(rows))
            await box.copy_in(str(ROOT / "verify.py"), "/verify.py")
            await box.copy_in(str(path), "/rows.json")
        proc = await box.exec("python", args=["/verify.py", "/rows.json"])

        async def collect(stream):
            return "".join([chunk async for chunk in stream])

        out, _, status = await asyncio.gather(collect(proc.stdout()), collect(proc.stderr()), proc.wait())
        if status.exit_code:
            raise RuntimeError("Verifier failed")
        return json.loads(out)
    finally:
        try:
            if created:
                await runtime.remove(name, force=True)
        finally:
            runtime.close()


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
    run = sandcovery(program) if args.sandcovery else json.loads(
        subprocess.check_output(["node", "-e", program], timeout=10))
    rows = run["predictions"]
    # Only relay records identical to the bundled local experiment to a second provider.
    reference = json.loads(subprocess.check_output(["node", "-e", program], timeout=10))
    if rows != reference["predictions"]:
        raise RuntimeError("HOLD: predictions diverged from the bundled local run")
    checked = asyncio.run(boxlite_verify(rows)) if args.boxlite else verify(rows)
    if args.inject_disagreement:
        run["events"][0]["status"] = "fail" if run["events"][0]["status"] == "pass" else "pass"
    status = compare(run, checked)
    print(json.dumps(dict(runner="Sandcovery" if args.sandcovery else "Node local",
                          verifier="BoxLite" if args.boxlite else "Python local",
                          program_sha256=hashlib.sha256(program.encode()).hexdigest(),
                          simulated_fault=args.inject_disagreement, mismatches=checked,
                          verification=status, benchmark=run), indent=2))
    if status != "MATCH":
        raise SystemExit(2)


if __name__ == "__main__":
    main()
