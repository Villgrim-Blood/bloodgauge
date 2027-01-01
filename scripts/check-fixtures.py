#!/usr/bin/env python3
"""Check every committed fixture using independent Python and JS implementations."""
import json, pathlib, subprocess, sys
root=pathlib.Path(__file__).resolve().parents[1]/"examples"/"histogram"
m=json.loads((root/"manifest.template.json").read_text(encoding="utf-8"))
for c in m["cases"]:
    expected=json.loads(subprocess.check_output([sys.executable,str(root/"oracle.py"),*c["args"]],text=True))
    actual=json.loads(subprocess.check_output(["node",str(root/"histogram.cjs"),*c["args"]],text=True))
    if expected!=c["expected"] or actual["result"]!=expected:
        raise SystemExit("Fixture mismatch: "+c["id"])
    print("Oracle and JS exact:",c["id"],"seed",c["seed"])
