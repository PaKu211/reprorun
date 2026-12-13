import json
import subprocess
import sys
import unittest

import replay_cloud as rr


class RoutingTest(unittest.TestCase):
    def test_cross_language(self):
        script = (rr.ROOT / "dist/replay.js").read_text() + "\nconsole.log(JSON.stringify(replay()))"
        js = json.loads(subprocess.check_output(["node", "-e", script], timeout=10))
        py = json.loads(subprocess.check_output([sys.executable, "-c", rr.python_runner()], timeout=10))
        self.assertEqual(js["predictions"], py["predictions"])
        self.assertEqual(js["summary"], py["summary"])
        failures = rr.verify(py["predictions"])
        self.assertEqual(rr.compare(py, failures), "MATCH")
        py["events"][0]["status"] = "fail"
        self.assertEqual(rr.compare(py, failures), "HOLD")

    def test_missing_event(self):
        self.assertEqual(rr.compare({"events": []}, {"A": [], "B": []}), "HOLD")

    def test_missing_label(self):
        with self.assertRaises(ValueError):
            rr.verify([])


if __name__ == "__main__":
    unittest.main()
