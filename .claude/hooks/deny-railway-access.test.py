#!/usr/bin/env python3
"""Offline tests for Railway PreToolUse guard. No network or Railway credentials."""
import json
import subprocess
import sys
from pathlib import Path
HOOK = Path(__file__).with_name('deny-railway-access.py')

def run(name, command=''):
    p = subprocess.run([sys.executable, str(HOOK)], input=json.dumps({'tool_name':name,'tool_input':{'command':command}}), text=True, capture_output=True, check=True)
    return json.loads(p.stdout).get('hookSpecificOutput', {}).get('permissionDecision') if p.stdout.strip() else None

blocked = [
    ('Bash','railway status --json'),
    ('Bash','/home/user/.railway/bin/railway deploy'),
    ('Bash','env FOO=1 railway variables set X=Y'),
    ('Bash','python3 .claude/skills/use-railway/scripts/analyze-postgres.py --service db'),
    ('Bash','curl -X POST https://backboard.railway.app/graphql'),
    ('Bash','wget https://api.railway.app/graphql'),
    ('Bash',"python3 -c 'import requests; requests.post(\"https://backboard.railway.app/graphql\")'"),
    ('Bash',"node -e 'fetch(\"https://backboard.railway.app/graphql\")'"),
    ('Bash','bash -c \"/opt/bin/railway delete\"'),
    ('mcp__Railway__deploy','{}'),
    ('mcp__railway__delete_service','{}'),
]
allowed = [('Bash','bun test'),('Bash','git status --short'),('Read','railway docs')]
for name, cmd in blocked:
    assert run(name,cmd) == 'deny', (name,cmd)
for name, cmd in allowed:
    assert run(name,cmd) is None, (name,cmd)
print(f'PASS: {len(blocked)} denied, {len(allowed)} unrelated operations unaffected')
