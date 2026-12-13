# ReproRun • Which agent should we ship?

[Try the live release audit](https://reprorun-audit.workspace-lo-1146.chatgpt.site) · [Inspect a real MCP exchange](dist/agent-session.json) · [Sample data](examples/)

**Agent Stack 48 · Tools & Toolkits for AI Agents · Human+Tech Week**

A support lead has to choose between two agents. A reports 95%, B reports 84%. Both numbers are arithmetically correct, but A left five timeouts out of its denominator. ReproRun reconciles both reports against the task manifest and the final event log. The decision changes when the evidence changes.

## Try it in one minute

1. Click T21, the first amber cell. The summary omits it but the event log records a timeout. A completed 19/25 within the agreed service window and B completed 21/25.
2. Click **Hide five logs**. The 76–96% range includes B's 84%, so the reviewer withholds a recommendation. Restore the logs, then choose **Conflicting data** to see a hard stop.
3. Open **MCP session** and replay the three tool calls. The browser recomputes the responses against a local copy of the pinned synthetic inputs. The stored session came from Codex operating the interactive Python MCP client. No model credentials are needed for replay.
4. In **Experiments**, run the separate ticket-routing benchmark. Two small models train in-browser, score 25 new tickets each and tie at 23/25. Inspect Q09 and Q14. They get different tickets wrong.
5. In Audit, record a recommendation or hold, then export the evidence and human decision as JSON. The review lives in memory until a run changes or the page reloads. No software is deployed.

## Run locally

From the repository root with Python 3.12 and Node 22+:

    python -m http.server 8000 --bind 127.0.0.1 --directory dist
    # Open http://127.0.0.1:8000 in your browser.

In another terminal:

    node --test test/engine.test.js
    python -m unittest discover -s test
    node cli.js files
    python replay_cloud.py
    python replay_cloud.py --inject-disagreement   # expected HOLD, exit 2

Static hosting only needs dist/. No build step, cookies or database. Import reads local files in memory. The optional Wellknown search sends only the search phrase and normal request metadata to the registry. Returned providers are leads for future evaluations, never assigned results from our examples.

## MCP workflow

    python -m venv .venv
    . .venv/bin/activate
    python -m pip install -r requirements.txt
    python reviewer.py files
    python reviewer.py missing
    python reviewer.py live

Point your MCP client at the absolute paths of this virtual environment's Python and server.py. Ensure Node is on PATH. Example client configuration:

~~~json
{"mcpServers":{"reprorun":{"command":"/absolute/reprorun/.venv/bin/python","args":["/absolute/reprorun/server.py"],"env":{"REPRORUN_DIR":"/absolute/reprorun/examples"}}}}
~~~

Ask the host agent: “Use compare_reports on files. Look up omitted task IDs with lookup_events using the digest returned. Call audit_release on that same digest. Explain which agent met the service rule more often. Cite the exceptions and withhold a recommendation if evidence is incomplete.”

The host AI selects tools. The read-only server exposes three tools via FastMCP and a local Node subprocess. The standalone reviewer.py client implements a deterministic coverage-driven policy. Use its --interactive switch to send JSON lines with tool and args, ending with {"tool":"finish"}. The server re-reads inputs for each call and rejects digest changes. Tools cannot set an arbitrary input path, change a score or deploy software. Sources are files, baseline, missing, conflict and live. Browser tool traces run the same JS logic locally, independently of the stdio process.

## Import contract and limits

Use the three files in examples/ as templates or point REPRORUN_DIR to a folder containing exactly those input names. Each input is limited to 1 MiB. Plain UTF-8 CSV, exact header, no quoting or embedded commas. IDs use 1–90 letters, digits, dots, underscores or hyphens.

* manifest.json defines 1–2,000 unique tasks, a shared dataset and grader, positive integer seconds, and attempts = 1.
* summary.csv contains agent,task_id,status. The displayed reported metric uses pass / (pass + fail). A zero denominator displays no score.
* events.csv contains agent,task_id,status,event_id with unique evidence IDs. Agents are A and B. Allowed statuses are pass, fail and timeout. One row per agent-task pair per file.

Both agents must use the same declared policy. The system trusts the operator's manifest and grader. Duplicate or conflicting data blocks comparison. Each absent final event adds one possible pass to the upper bound. Any missing evidence pauses the release even when the ordering cannot change. A timeout is an observed miss. An omitted row alone says nothing about the outcome. Hashes detect changes relative to a known digest and cannot certify authenticity. The examples are synthetic, with no claims about vendor performance, significance or production latency.

## Separate reproducibility check

dist/replay.js trains a nearest-example word overlap classifier and multinomial Naive Bayes on 21 short examples. verify.py independently grades predictions against supplied labels. replay_cloud.py compares per-task failures and refuses disagreement. It tests the built-in routing benchmark, never fills missing historical events. The output contains the run, program hash, runner, verifier, and fault flag.

Cloud adapters are optional and require your own credentials. On 13 December 2026, Sandcovery ran both classifiers in Python. The local JavaScript implementation matched all 50 predictions. BoxLite independently graded those predictions and reported the same failed tasks. Both deletion requests succeeded. [Inspect the recorded run](dist/cloud-run.json) or open Experiments and select Check 50 predictions. This is a recorded observation, not a signed provider attestation. Set SANDCOVERY_API_KEY and BOXLITE_API_KEY in the process environment, never in dist/ or tracked files. Check provider billing and capacity before running.

    python replay_cloud.py --sandcovery --boxlite

Either flag works alone. Sandcovery runs the fixed Python benchmark in routing.py with a 300-second TTL and requests cleanup. BoxLite Cloud receives only the bundled synthetic predictions and reference labels after a local consistency check, runs the Python verifier, then requests removal. On network errors check both dashboards for orphaned resources. No customer data is accepted by this runner.

[Wellknown API](https://wellknown.network/docs/api) · [Sandcovery quickstart](https://www.sandcovery.com/docs/quickstart) · [BoxLite quickstart](https://docs.boxlite.ai/cloud/quickstart)

## Adoption

Start with a support engineering team reviewing a release candidate. A pilot would compare manual review time, recovered omissions and false approvals on redacted historical runs. The next product step is a paid team CI check with shared policies and retained evidence. Those are proposed features. This demo has no commercial validation.
