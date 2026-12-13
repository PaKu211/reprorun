"""A second implementation that sees predictions and reference labels, not JS scores."""
import json
import sys


def verify(rows):
    if len(rows) != 25 or {x["task_id"] for x in rows} != {f"Q{i:02}" for i in range(1, 26)}:
        raise ValueError("Expected Q01 to Q25 exactly once")
    if not all(row[k] in ("Access", "Billing", "Shipping") for row in rows for k in ("gold", "A", "B")):
        raise ValueError("Unknown class")
    return {a: sorted(row["task_id"] for row in rows if row[a] != row["gold"]) for a in ("A", "B")}


if __name__ == "__main__":
    with open(sys.argv[1], encoding="utf8") as f:
        print(json.dumps(verify(json.load(f))))
