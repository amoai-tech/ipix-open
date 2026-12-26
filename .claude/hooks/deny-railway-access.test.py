#!/usr/bin/env python3
"""Offline tests for scoped read-only Railway guard. No credentials or network."""
import json
import subprocess
from pathlib import Path

HOOK = Path(__file__).with_name("deny-railway-access.py")


def run(name: str, command: str = "", args: dict | None = None) -> str | None:
    process = subprocess.run(
        ["python3", ".claude/hooks/deny-railway-access.py"],
        input=json.dumps({"tool_name": name, "tool_input": args if args is not None else {"command": command}}),
        text=True,
        capture_output=True,
        check=True,
    )
    return json.loads(process.stdout).get("hookSpecificOutput", {}).get("permissionDecision") if process.stdout.strip() else None


project = "9a4b1827-17c7-41ef-8ba4-035dfde8a480"
environment = "0062c425-121a-4054-a331-14b1bace8963"
service = "67175fce-4431-4ff0-baf7-6a5ec4a7131d"
scope = f"--project {project} --environment {environment} --service {service}"
script = ".claude/skills/use-railway/scripts/railway-api.sh"
blocked = [
    ("Bash", "nice -n 5 railway variables"),
    ("Bash", "find . -exec railway variables \\;"),
    ("Bash", "watch railway variables"),
    ("Bash", "ionice railway variables"),
    ("Bash", "R=railway; $R variables"),
    ("Bash", "xargs -a f railway variables"),
    ("Bash", f"source {script} 'mutation {{ example }}'"),
    ("Bash", f". {script}"),
    ("Bash", f"railway logs {scope}"),
    ("Bash", f"railway logs {scope} --since 1h"),
    ("Bash", f"railway logs {scope} --lines 201"),
    ("Bash", f"railway logs {scope} --lines 0"),
    ("Bash", f"railway logs {scope} --lines 50 --tail 999"),
    ("Bash", f"xargs railway status {scope} --json"),
    ("mcp__railway-mcp-server__deploy", "", {}),
    ("mcp__plugin_railway_railway__deploy", "", {}),
    ("mcp__plugin_railway_hosted__unknown-tool", "", {}),
    ("mcp__railway__list-services", "", {"projectId": project}),
    ("Bash", "railway up"),
    ("Bash", "timeout 30 railway status --json"),
    ("Bash", "timeout 30 railway up"),
    ("Bash", "xargs railway status --json"),
    ("Bash", "$(command -v railway) status --json"),
    ("Bash", "echo `railway variables`"),
    ("Bash", "xargs -I{} sh -c 'railway up'"),
    ("Bash", "railway ssh --project 9a4b1827-17c7-41ef-8ba4-035dfde8a480 --environment 0062c425-121a-4054-a331-14b1bace8963 --service 67175fce-4431-4ff0-baf7-6a5ec4a7131d"),
    ("Bash", "railway redeploy --project 9a4b1827-17c7-41ef-8ba4-035dfde8a480 --environment 0062c425-121a-4054-a331-14b1bace8963 --service 67175fce-4431-4ff0-baf7-6a5ec4a7131d"),
    ("Bash", "railway variables set KEY=value --project 9a4b1827-17c7-41ef-8ba4-035dfde8a480 --environment 0062c425-121a-4054-a331-14b1bace8963 --service 67175fce-4431-4ff0-baf7-6a5ec4a7131d"),
    ("Bash", "railway status --json"),
    ("Bash", "railway status --project not-a-uuid --environment 0062c425-121a-4054-a331-14b1bace8963 --service 67175fce-4431-4ff0-baf7-6a5ec4a7131d --json"),
    ("Bash", "railway status --project 9a4b1827-17c7-41ef-8ba4-035dfde8a480 --project 9a4b1827-17c7-41ef-8ba4-035dfde8a480 --environment 0062c425-121a-4054-a331-14b1bace8963 --service 67175fce-4431-4ff0-baf7-6a5ec4a7131d --json"),
    ("Bash", "railway logs --project 9a4b1827-17c7-41ef-8ba4-035dfde8a480 --environment 0062c425-121a-4054-a331-14b1bace8963"),
    ("Bash", "/home/user/.railway/bin/railway service delete"),
    ("Bash", "env FOO=1 railway variables set X=Y"),
    ("Bash", "sudo -u deployer railway service delete"),
    ("Bash", "python3 .claude/skills/use-railway/scripts/analyze-postgres.py --service db"),
    ("Bash", "bash .claude/skills/use-railway/scripts/railway-api.sh 'query { me { id } }'"),
    ("Bash", "curl -X POST https://backboard.railway.app/graphql"),
    ("Bash", "wget https://api.railway.app/graphql"),
    ("Bash", "python3 -c 'import requests; requests.post(\"https://backboard.railway.app/graphql\")'"),
    ("Bash", """python3 -c 'import subprocess; subprocess.run([\"railway\", \"delete\"])'"""),
    ("Bash", """python3 -c 'import os; os.system(\"railway status\")'"""),
    ("Bash", """node -e 'require(\"child_process\").spawn(\"railway\", [\"delete\"])'"""),
    ("Bash", "bash -c \"/opt/bin/railway delete\""),
    ("Bash", "echo safe && env A=B /opt/bin/railway service delete"),
    ("Bash", "npx @railway/cli up"),
    ("Bash", "npm exec -- railway up"),
    ("Bash", "pnpm exec railway deploy"),
    ("Bash", "corepack pnpm exec railway redeploy"),
    ("mcp__Railway__set_variables", "", {"projectId": project, "environmentId": environment, "serviceId": service}),
    ("mcp__Railway__delete_service", "", {"projectId": project, "serviceId": service}),
    ("mcp__Railway__list_variables", "", {"projectId": project, "environmentId": environment, "serviceId": service}),
    ("mcp__Railway__describe_service", "", {"projectId": project, "environmentId": environment}),
    ("mcp__Railway__describe_service", "", {"projectId": "not-a-uuid", "environmentId": environment, "serviceId": service}),
    ("mcp__Railway__unknown_future_tool", "", {}),
]
allowed = [
    ("Bash", "xargs grep -n railway"),
    ("Bash", "xargs rg railway"),
    ("Bash", "find . -exec grep railway {} +"),
    ("Bash", f"railway logs {scope} -n 200"),
    ("Bash", f"railway logs {scope} --lines=50"),
    ("mcp__railway__list-services", "", {"projectId": project, "environmentId": environment}),
    ("mcp__plugin_railway_hosted__describe-service", "", {"projectId": project, "environmentId": environment, "serviceId": service}),
    ("mcp__railway-mcp-server__railql-query", "", {"projectId": project, "environmentId": environment}),
    ("Bash", 'git commit -m "enforce Railway guard"'),
    ("Bash", "grep -rn railway docs"),
    ("Bash", 'rg -n "railway status" .claude'),
    ("Bash", 'grep -R "https://docs.railway.com" docs'),
    ("Bash", 'rg "https://backboard.railway.app/graphql" docs'),
    ("Bash", 'echo "curl https://backboard.railway.app/graphql"'),
    ("Bash", """python3 -c 'print(\"https://backboard.railway.app/graphql\")'"""),
    ("Bash", "bash .claude/skills/use-railway/scripts/railway-api.test.sh"),
    ("Bash", "python3 .claude/hooks/deny-railway-access.test.py"),
    ("Bash", "cat .claude/skills/use-railway/scripts/railway-api.sh"),
    ("Bash", "sed -n '1,40p' .claude/skills/use-railway/scripts/railway-api.sh"),
    ("Bash", "railway whoami"),
    ("Bash", "railway --version"),
    ("Bash", "railway status --project 9a4b1827-17c7-41ef-8ba4-035dfde8a480 --environment 0062c425-121a-4054-a331-14b1bace8963 --service 67175fce-4431-4ff0-baf7-6a5ec4a7131d --json"),
    ("Bash", "timeout 30 railway status --project 9a4b1827-17c7-41ef-8ba4-035dfde8a480 --environment 0062c425-121a-4054-a331-14b1bace8963 --service 67175fce-4431-4ff0-baf7-6a5ec4a7131d --json"),
    ("Bash", "railway logs --project 9a4b1827-17c7-41ef-8ba4-035dfde8a480 --environment 0062c425-121a-4054-a331-14b1bace8963 --service 67175fce-4431-4ff0-baf7-6a5ec4a7131d --lines 50 --json"),
    ("Bash", "railway environment list --project 9a4b1827-17c7-41ef-8ba4-035dfde8a480 --json"),
    ("Bash", "railway bucket list --project 9a4b1827-17c7-41ef-8ba4-035dfde8a480 --environment 0062c425-121a-4054-a331-14b1bace8963 --json"),
    ("Bash", "railway bucket info --project 9a4b1827-17c7-41ef-8ba4-035dfde8a480 --environment 0062c425-121a-4054-a331-14b1bace8963 --bucket uploads --json"),
    ("Bash", "railway service list --project 9a4b1827-17c7-41ef-8ba4-035dfde8a480 --environment 0062c425-121a-4054-a331-14b1bace8963 --json"),
    ("Bash", "railway deployment list --project 9a4b1827-17c7-41ef-8ba4-035dfde8a480 --environment 0062c425-121a-4054-a331-14b1bace8963 --service 67175fce-4431-4ff0-baf7-6a5ec4a7131d --json"),
    ("mcp__Railway__whoami", "", {}),
    ("mcp__Railway__list_projects", "", {}),
    ("mcp__Railway__describe_service", "", {"projectId": project, "environmentId": environment, "serviceId": service}),
    ("mcp__Railway__list_deployments", "", {"projectId": project, "environmentId": environment, "serviceId": service}),
    ("mcp__Railway__get_status", "", {"projectId": project, "environmentId": environment}),
    ("mcp__Railway__get_feature_flag", "", {"projectId": project, "name": "planner-enabled"}),
    ("mcp__Railway__get_deployment_diagnosis", "", {"projectId": project, "deploymentId": service}),
]
for name, command, *extra in blocked:
    assert run(name, command, extra[0] if extra else None) == "deny", (name, command, extra)
for name, command, *extra in allowed:
    assert run(name, command, extra[0] if extra else None) is None, (name, command, extra)
print(f"PASS: {len(blocked)} writes/unscoped calls denied; {len(allowed)} safe reads/dev commands allowed")
