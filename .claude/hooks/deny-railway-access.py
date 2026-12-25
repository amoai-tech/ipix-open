#!/usr/bin/env python3
"""Fail-closed Claude Code PreToolUse guard for Railway access in iPix.

This is an agent-side guard only. Railway credentials and server-side RBAC remain
 the security boundary; this hook prevents accidental use of ambient credentials.
"""
import json
import re
import sys


def deny(reason: str) -> None:
    print(json.dumps({"hookSpecificOutput": {
        "hookEventName": "PreToolUse",
        "permissionDecision": "deny",
        "permissionDecisionReason": reason,
    }}))


def main() -> int:
    try:
        event = json.load(sys.stdin)
    except Exception:
        deny("Cannot validate tool request; failing closed for Railway access.")
        return 0
    name = str(event.get("tool_name", ""))
    data = event.get("tool_input") or {}
    command = str(data.get("command", "")) if isinstance(data, dict) else ""

    # Do not permit Railway MCP calls, regardless of tool naming/capitalization.
    if name.lower().startswith("mcp__railway__"):
        deny("Direct Railway MCP access is disabled in this repository. Use approved human-operated procedures.")
        return 0

    if name == "Bash":
        # Catch CLI invocations with prefixes, absolute paths, env wrappers,
        # shell separators, subshells, and script launchers.
        patterns = [
            r"(?<![\w.-])(?:[^\s;&|()]*[/\\])?railway(?:\.exe)?(?=\s|$)",
            r"(?:^|[;&|()]\s*)(?:python(?:3)?|uv|pipx|bash|sh|source)\b[^\n]*(?:railway|\.claude/skills/use-railway/scripts/)",
            r"https?://[^\s'\"]*railway\.(?:app|com)\b",
            r"(?:curl|wget)\b[^\n]*(?:railway\.app|railway\.com/api)",
        ]
        if any(re.search(p, command, re.IGNORECASE) for p in patterns):
            deny("Railway access is blocked by the iPix repository guard. Use an explicitly approved, least-privilege human-operated workflow.")
            return 0
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
