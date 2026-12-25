#!/usr/bin/env python3
"""Offline tests for Railway PreToolUse guard. No network or Railway credentials."""
import json
import subprocess
import sys
from pathlib import Path

HOOK = Path(__file__).with_name("deny-railway-access.py")


def run(name: str, command: str = "") -> str | None:
    process = subprocess.run(
        [sys.executable, str(HOOK)],
        input=json.dumps({"tool_name": name, "tool_input": {"command": command}}),
        text=True,
        capture_output=True,
        check=True,
    )
    return json.loads(process.stdout).get("hookSpecificOutput", {}).get("permissionDecision") if process.stdout.strip() else None


blocked = [
    ("Bash", "railway status --json"),
    ("Bash", "/home/user/.railway/bin/railway deploy"),
    ("Bash", "env FOO=1 railway variables set X=Y"),
    ("Bash", "FOO=1 railway variables set X=Y"),
    ("Bash", "python3 .claude/skills/use-railway/scripts/analyze-postgres.py --service db"),
    ("Bash", "curl -X POST https://backboard.railway.app/graphql"),
    ("Bash", "wget https://api.railway.app/graphql"),
    ("Bash", "python3 -c 'import requests; requests.post(\"https://backboard.railway.app/graphql\")'"),
    ("Bash", "node -e 'fetch(\"https://backboard.railway.app/graphql\")'"),
    ("Bash", "bash -c \"/opt/bin/railway delete\""),
    ("Bash", "echo safe && env A=B /opt/bin/railway service delete"),
    ("Bash", "npx @railway/cli status"),
    ("Bash", "sudo -u deployer railway service delete"),
    ("Bash", "python3 -c 'import subprocess; subprocess.run([\"railway\", \"delete\"])'"),
    ("Bash", "python3 -c 'import os; os.system(\"railway status\")'"),
    ("Bash", "node -e 'require(\"child_process\").spawn(\"railway\", [\"delete\"])'"),
    ("mcp__Railway__deploy", "{}"),
    ("mcp__railway__delete_service", "{}"),
]
allowed = [
    ("Bash", 'git commit -m "enforce Railway guard"'),
    ("Bash", "grep -rn railway docs"),
    ("Bash", 'rg -n "railway status" .claude'),
    ("Bash", "bash .claude/skills/use-railway/scripts/railway-api.test.sh"),
    ("Bash", "python3 .claude/hooks/deny-railway-access.test.py"),
    ("Bash", "bun test"),
    ("Bash", "git status --short"),
    ("Read", "railway docs"),
]
for name, command in blocked:
    assert run(name, command) == "deny", (name, command)
for name, command in allowed:
    assert run(name, command) is None, (name, command)
print(f"PASS: {len(blocked)} Railway paths denied; {len(allowed)} harmless commands allowed")
