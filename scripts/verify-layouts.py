"""Run after starting the AURYN local preview. See PREVIEW-LOCALLY.md."""
from pathlib import Path
import os
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
failures = []
for check in ("comparisons", "workspaces", "touch", "responsive", "atlas", "phone", "focus", "studio"):
    target = ROOT / "scripts" / f"verify-{check}.py"
    print(f"Running {target.name}", flush=True)
    run = subprocess.run([sys.executable, str(target)], cwd=ROOT,
                         env={"PORT": "3000", **os.environ})
    if run.returncode:
        failures.append(check)
if failures:
    print("Failed checks — " + ", ".join(failures), file=sys.stderr)
    sys.exit(1)
print("All eight layout suites passed.")
