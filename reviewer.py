"""Evidence-driven MCP client. No model key or external network needed."""
import asyncio
import os
import json
import sys
from pathlib import Path
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client


async def review(source, interactive=False):
    trace = []
    params = StdioServerParameters(command=sys.executable, args=[str(Path(__file__).with_name("server.py"))],
                                  env={k: v for k, v in os.environ.items() if k == 'REPRORUN_DIR'})
    async with stdio_client(params) as (reader, writer), ClientSession(reader, writer) as client:
        await client.initialize()

        async def call(tool, **args):
            args["source"] = source
            reply = await client.call_tool(tool, args)
            if reply.isError:
                raise ValueError(reply.content[0].text)
            data = json.loads(reply.content[0].text)
            trace.append(dict(tool=tool, args=args, response=data))
            return data

        if interactive:
            while True:
                req = json.loads(input())
                if req['tool'] == 'finish':
                    return dict(source=source, trace=trace)
                print(json.dumps(await call(req['tool'], **req.get('args', {}))), flush=True)

        comparison = await call("compare_reports")
        digest = comparison["digest"]
        for agent in ("A", "B"):
            gaps = comparison["result"].get(agent, {}).get("omitted", [])
            for start in range(0, len(gaps), 100):
                await call("lookup_events", digest=digest, agent=agent, task_ids=gaps[start:start+100])
        audit = (await call("audit_release", digest=digest))["result"]
        winner = audit["verdict"]
        decision = "Review candidate " + winner if winner in ("A", "B") else "Hold"
        return dict(recommendation=decision, audit=audit, trace=trace)


if __name__ == "__main__":
    report = asyncio.run(review(sys.argv[1] if len(sys.argv) > 1 else "files", '--interactive' in sys.argv))
    print(json.dumps(report, indent=2))
