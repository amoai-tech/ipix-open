#!/usr/bin/env python3
"""Allow scoped Railway reads; deny writes and unscoped access in Claude Code."""
import json
import re
import shlex
import sys
from pathlib import PurePosixPath

DENIAL = "Railway access is blocked by the iPix least-privilege guard. Use scoped read-only access; mutations require explicit approval through the approved human workflow."
RAILWAY_URL = re.compile(r"https?://[^\s'\"]*railway\.(?:app|com)\b", re.IGNORECASE)
CODE_LAUNCH = re.compile(
    r"(?:subprocess\.(?:run|call|Popen)|os\.(?:system|exec[lvpe]*|spawn[lvpe]*)|"
    r"child_process[\"']?\)?\s*\.\s*(?:exec|spawn|execFile)|\bspawnSync|\bexecSync)"
    r"[\s\S]{0,240}\brailway(?:\.exe)?\b",
    re.IGNORECASE,
)
HTTP_CLIENT_CALL = re.compile(
    r"(?:requests\.(?:get|post|put|patch|delete|request)|httpx\.(?:get|post|put|patch|delete|request)|"
    r"urlopen|urllib\.request|fetch\s*\(|axios\.(?:get|post|put|patch|delete)|got\s*\()",
    re.IGNORECASE,
)
RESOURCE_ID = re.compile(r"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$")
SHELL_SUBSTITUTION = re.compile(
    r"(?:\$\(\s*(?:(?:command\s+-v|which|type\s+-P)\s+)?(?:[^()\s]*/)?railway(?:\.exe)?(?:\s+[^)]*)?\s*\)|"
    r"`\s*(?:(?:command\s+-v|which|type\s+-P)\s+)?(?:[^`\s]*/)?railway(?:\.exe)?(?:\s+[^`]*)?`)" ,
    re.IGNORECASE,
)
SEPARATORS = {";", "&&", "||", "|", "&", "(", ")"}
PREFIXES = {"env", "sudo", "command", "exec", "time", "nohup", "nice", "timeout", "stdbuf", "setsid"}
PACKAGE_LAUNCHERS = {"npm", "npx", "bunx", "pnpm", "yarn"}

# Only read operations are allowed. Unknown MCP operations fail closed.
MCP_READ_SCOPE = {
    "whoami": (), "list_workspaces": (), "list_projects": (),
    "search_docs": (), "fetch_docs": (), "list_changelog_entries": (),
    "get_changelog_entry": (), "search_templates": (), "describe_template": (),
    "list_inbound_hooks": ("projectId",),
    "list_services": ("projectId", "environmentId"),
    "describe_environment": ("projectId", "environmentId"),
    "describe_service": ("projectId", "environmentId", "serviceId"),
    "describe_database": ("projectId", "environmentId", "serviceId"),
    "audit_database": ("projectId", "environmentId", "serviceId"),
    "list_database_extensions": ("projectId", "environmentId", "serviceId"),
    "list_database_indexes": ("projectId", "environmentId", "serviceId"),
    "get_database_stats": ("projectId", "environmentId", "serviceId"),
    "list_service_backups": ("projectId", "environmentId", "serviceId"),
    "get_database_upgrade_status": ("projectId", "environmentId", "serviceId"),
    "get_staged_changes": ("projectId", "environmentId"),
    "get_service_config": ("projectId", "environmentId", "serviceId"),
    "railql_query": ("projectId", "environmentId"), "railql_validate": ("environmentId",),
    "railql_schema": ("environmentId",),
    "get_observability_dashboard": ("projectId",),
    "get_tracing": ("projectId", "environmentId", "serviceId"),
    "get_tracing_coverage": ("projectId", "environmentId", "serviceId"),
    "list_domains": ("projectId", "environmentId", "serviceId"),
    "domain_status": ("projectId", "environmentId", "serviceId"),
    "list_feature_flags": ("projectId",), "get_feature_flag": ("projectId", "name"),
    "list_deployments": ("projectId", "environmentId", "serviceId"),
    "get_status": ("projectId", "environmentId"),
    "get_deployment_diagnosis": ("projectId", "deploymentId"),
    "environment_status": ("projectId", "environmentId"),
    "list_tcp_proxies": ("projectId", "environmentId", "serviceId"),
    "list_webhooks": ("projectId",), "list_dashboard_items": ("projectId",),
    "list_monitors": ("projectId", "environmentId"),
    "list_automations": ("environmentId",),
    "get_automation": ("automationId", "environmentId"),
    "list_automation_triggers": ("automationId", "environmentId"),
    "list_automation_runs": ("automationId", "environmentId"),
    "get_automation_run": ("automationId", "environmentId", "runId"),
    "list_bucket_files": ("projectId", "environmentId", "bucketId"),
}

# Service-scoped CLI reads need all three explicit Railway resource IDs.
CLI_READS = {
    ("status",): ("--project", "--environment", "--service"),
    ("logs",): ("--project", "--environment", "--service"),
    ("metrics",): ("--project", "--environment", "--service"),
    ("service", "list"): ("--project", "--environment"),
    ("deployment", "list"): ("--project", "--environment", "--service"),
    ("environment", "list"): ("--project",),
    ("bucket", "list"): ("--project", "--environment"),
    ("bucket", "info"): ("--project", "--environment", "--bucket"),
    ("whoami",): (),
}


def deny(reason: str = DENIAL) -> None:
    print(json.dumps({"hookSpecificOutput": {
        "hookEventName": "PreToolUse",
        "permissionDecision": "deny",
        "permissionDecisionReason": reason,
    }}))


def shell_segments(command: str) -> list[list[str]]:
    lexer = shlex.shlex(command, posix=True, punctuation_chars=";&|()")
    lexer.whitespace_split = True
    lexer.commenters = ""
    segments: list[list[str]] = []
    current: list[str] = []
    for token in lexer:
        if token in SEPARATORS:
            if current:
                segments.append(current)
                current = []
        else:
            current.append(token)
    if current:
        segments.append(current)
    return segments


def flags_present(args: list[str], required: tuple[str, ...]) -> bool:
    for flag in required:
        values: list[str] = []
        for index, value in enumerate(args):
            if value == flag:
                if index + 1 >= len(args) or args[index + 1].startswith("-"):
                    return False
                values.append(args[index + 1])
            elif value.startswith(flag + "="):
                values.append(value.split("=", 1)[1])
        # Duplicate selectors are ambiguous: fail closed rather than guess CLI precedence.
        if len(values) != 1 or not values[0]:
            return False
        if flag in {"--project", "--environment", "--service"} and not RESOURCE_ID.fullmatch(values[0]):
            return False
    return True


def railway_cli_denied(argv: list[str], depth: int = 0) -> bool:
    if not argv or depth > 5:
        return True
    args = list(argv)
    while args:
        token = args[0]
        if re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*=.*", token):
            args.pop(0)
            continue
        if token.startswith("$"):
            return True
        if token in PREFIXES:
            args.pop(0)
            if token == "env":
                while args and (args[0].startswith("-") or re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*=.*", args[0])):
                    args.pop(0)
            elif token == "sudo":
                while args and args[0].startswith("-"):
                    option = args.pop(0)
                    if option in {"-u", "-g", "-h", "-p", "-C", "-T"} and args:
                        args.pop(0)
            elif token == "nice":
                while args and args[0].startswith("-"):
                    option = args.pop(0)
                    if option in {"-n", "--adjustment"} and args:
                        args.pop(0)
            elif token == "timeout":
                while args and args[0].startswith("-"):
                    option = args.pop(0)
                    if option in {"-k", "--kill-after", "-s", "--signal"} and args:
                        args.pop(0)
                if args:
                    args.pop(0)  # timeout duration
            elif token == "stdbuf":
                while args and args[0].startswith("-"):
                    option = args.pop(0)
                    if option in {"-i", "-o", "-e"} and args:
                        args.pop(0)
            elif token == "setsid":
                while args and args[0].startswith("-"):
                    args.pop(0)
            continue
        break
    if not args:
        return False

    executable = args[0] if args[0] == "." else PurePosixPath(args[0]).name.lower()
    cli_args = args[1:]
    joined = " ".join(args)
    if executable in {"curl", "wget", "http", "https"} and RAILWAY_URL.search(joined):
        return True
    if executable in {"python", "python3", "node", "bun", "deno", "ruby", "perl"} and RAILWAY_URL.search(joined) and HTTP_CLIENT_CALL.search(joined):
        return True
    if executable in PACKAGE_LAUNCHERS:
        launcher_index = next((index for index, value in enumerate(cli_args[:8]) if value in {"railway", "@railway/cli"}), None)
        if launcher_index is None:
            return False
        cli_args = cli_args[launcher_index + 1:]
    elif executable == "xargs":
        index = 1
        options_with_values = {"-a", "--arg-file", "-E", "-I", "-L", "-n", "-P", "-s", "-d", "--eof", "--replace", "--max-lines", "--max-args", "--max-procs", "--max-chars", "--delimiter"}
        while index < len(args):
            value = args[index]
            if value == "--":
                index += 1
                break
            if value in options_with_values:
                index += 2
                continue
            if value.startswith("-"):
                index += 1
                continue
            break
        return index < len(args) and (PurePosixPath(args[index]).name.lower() in {"railway", "railway.exe"} or railway_cli_denied(args[index:], depth + 1))
    elif executable == "find":
        return any(railway_cli_denied(args[index + 1:], depth + 1)
                   for index, value in enumerate(args) if value in {"-exec", "-execdir", "-ok", "-okdir"})
    elif executable in {"watch", "ionice"}:
        return any(railway_cli_denied(args[index:], depth + 1)
                   for index in range(1, len(args))
                   if PurePosixPath(args[index]).name.lower() in {"railway", "railway.exe", "bash", "sh"})
    elif executable == "corepack":
        return any(railway_cli_denied(part, depth + 1) for part in shell_segments(" ".join(args[1:])))
    elif executable not in {"railway", "railway.exe"}:
        if executable in {"bash", "sh", "zsh", "dash"}:
            for index, value in enumerate(args[1:], start=1):
                if value in {"-c", "-lc", "-ec"} and index + 1 < len(args):
                    return any(railway_cli_denied(part, depth + 1) for part in shell_segments(args[index + 1]))
        script_candidates = args if executable in {"python", "python3", "bash", "sh", "zsh", "dash", "source", "."} else args[:1]
        for value in script_candidates:
            normalized = value.replace("\\", "/")
            if ".claude/skills/use-railway/scripts/" in normalized and not normalized.endswith("railway-api.test.sh"):
                return True
        return False

    # Ignore global CLI options before the subcommand.
    if cli_args in (["--version"], ["version"]):
        return False
    while cli_args and cli_args[0].startswith("-"):
        flag = cli_args.pop(0)
        if flag in {"--project", "--environment", "--service", "--workspace"} and cli_args:
            cli_args.pop(0)
    if not cli_args:
        return True
    subcommand = (cli_args[0], cli_args[1]) if len(cli_args) > 1 and cli_args[0] in {"service", "deployment", "environment", "bucket"} else (cli_args[0],)
    required = CLI_READS.get(subcommand)
    if required is None:
        return True
    if not flags_present(cli_args[1:], required):
        return True
    if subcommand == ("logs",):
        limits = []
        for index, value in enumerate(cli_args[1:], start=1):
            if value in {"--lines", "-n", "--tail"}:
                limits.append(cli_args[index + 1] if index + 1 < len(cli_args) else "")
            elif value.startswith(("--lines=", "--tail=", "-n=")):
                limits.append(value.split("=", 1)[1])
            elif value.startswith("-n") and len(value) > 2:
                limits.append(value[2:])
        return not (len(limits) == 1 and re.fullmatch(r"[0-9]{1,3}", limits[0]) and 1 <= int(limits[0]) <= 200)
    return False


def mcp_denied(name: str, data: object) -> bool:
    parts = name.lower().split("__", 2)
    if len(parts) < 2 or parts[0] != "mcp" or "railway" not in parts[1]:
        return False
    if len(parts) != 3:
        return True
    operation = parts[2].replace("-", "_")
    required = MCP_READ_SCOPE.get(operation)
    if required is None:
        return True
    args = data if isinstance(data, dict) else {}
    for field in required:
        value = args.get(field)
        if not isinstance(value, str) or not value.strip():
            return True
        if field in {"projectId", "environmentId", "serviceId"} and not RESOURCE_ID.fullmatch(value):
            return True
    return False


def main() -> int:
    try:
        event = json.load(sys.stdin)
    except Exception:
        deny("Cannot validate tool request; failing closed for Railway access.")
        return 0
    name = str(event.get("tool_name", ""))
    data = event.get("tool_input") or {}
    command = str(data.get("command", "")) if isinstance(data, dict) else ""

    if mcp_denied(name, data):
        deny("This Railway MCP operation is not an approved read-only operation, or it lacks explicit resource IDs. Mutations require separate human approval.")
        return 0
    if name == "Bash":
        if SHELL_SUBSTITUTION.search(command):
            deny("Railway command substitution is disabled; use the approved scoped CLI or read-only MCP operation.")
            return 0
        if CODE_LAUNCH.search(command):
            deny("Launching Railway CLI through arbitrary code is disabled. Use the approved scoped CLI or read-only MCP operation.")
            return 0
        try:
            if any(railway_cli_denied(segment) for segment in shell_segments(command)):
                deny()
        except ValueError:
            if re.search(r"\brailway(?:\.exe)?\b", command, re.IGNORECASE):
                deny("Cannot safely parse a command containing a Railway executable reference; failing closed.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
