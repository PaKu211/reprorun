"""ReproRun MCP server. The operator controls the input directory."""
from typing import Literal
import json
import subprocess
from pathlib import Path
from mcp.server.fastmcp import FastMCP

mcp = FastMCP("ReproRun")
Source = Literal["files", "baseline", "missing", "conflict", "live"]


def invoke(name, source, expected=None, **args):
    request = dict(name=name, source=source, expected=expected, args=args)
    p = subprocess.run(
        ["node", str(Path(__file__).with_name("cli.js")), "--stdio"],
        input=json.dumps(request), text=True, capture_output=True, timeout=12,
    )
    if p.returncode:
        raise ValueError("Audit input changed or request invalid. Check data and start again.")
    return json.loads(p.stdout)


@mcp.tool()
def compare_reports(source: Source = "files") -> dict:
    """Find the denominator, coverage gaps and input digest for both agents."""
    return invoke("compare_reports", source)


@mcp.tool()
def lookup_events(source: Source, digest: str, agent: Literal["A", "B"], task_ids: list[str]) -> dict:
    """Fetch exactly the requested evidence IDs, statuses and omissions for a pinned input."""
    if not digest or not 1 <= len(task_ids) <= 100:
        raise ValueError("Use a digest and 1 to 100 task IDs.")
    return invoke("lookup_events", source, digest, agent=agent, task_ids=task_ids)


@mcp.tool()
def audit_release(source: Source, digest: str) -> dict:
    """Recompute the decision from all original records. Never deploy or change policy."""
    if not digest:
        raise ValueError("Missing digest")
    return invoke("audit_release", source, digest)


if __name__ == "__main__":
    mcp.run(transport="stdio")
