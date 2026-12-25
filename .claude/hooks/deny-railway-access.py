#!/usr/bin/env python3
"""Fail-closed Claude Code PreToolUse guard for Railway access in iPix.

This is an agent-side guard only. Railway credentials and server-side RBAC remain
 the security boundary; this hook prevents accidental use of ambient credentials.
"""
import json
import re
import shlex
import sys
from pathlib import PurePosixPath

DENIAL = "Railway access is blocked by the iPix repository guard. Use an explicitly approved, least-privilege human-operated workflow."
RAILWAY_URL = re.compile(r"https?://[^\s'\"]*railway\.(?:app|com)\b", re.IGNORECASE)
CODE_LAUNCH = re.compile(
    r"(?:subprocess\.(?:run|call|Popen)|os\.(?:system|exec[lvpe]*|spawn[lvpe]*)|"
    r"child_process[\"\\']?\)?\s*\.\s*(?:exec|spawn|execFile)|\bspawnSync|\bexecSync)"
    r"[\s\S]{0,240}\brailway(?:\.exe)?\b",
    re.IGNORECASE,
)
SEPARATORS = {";", "&&", "||", "|", "&", "(", ")"}
PREFIXES = {"env", "sudo", "command", "exec", "time", "nohup", "nice"}
PACKAGE_LAUNCHERS = {"npx", "bunx", "pnpm", "yarn"}


def deny(reason: str = DENIAL) -> None:
    print(json.dumps({"hookSpecificOutput": {
        "hookEventName": "PreToolUse",
        "permissionDecision": "deny",
        "permissionDecisionReason": reason,
    }}))


def shell_segments(command: str) -> list[list[str]]:
    """Tokenize shell commands while preserving quoted -c payloads as one token."""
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


def command_is_railway(argv: list[str], depth: int = 0) -> bool:
    """Recognize Railway commands by executable position, not incidental text."""
    if not argv or depth > 5:
        return False
    args = list(argv)
    while args:
        token = args[0]
        if re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*=.*", token):
            args.pop(0)
            continue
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
            continue
        break
    if not args:
        return False

    executable = args[0]
    basename = PurePosixPath(executable).name.lower()
    if basename in {"railway", "railway.exe"}:
        return True
    if basename in PACKAGE_LAUNCHERS and any(
        value == "railway" or value == "@railway/cli" for value in args[1:4]
    ):
        return True

    # Inspect the payload of shell -c wrappers, including nested wrappers.
    if basename in {"bash", "sh", "zsh", "dash"}:
        for index, value in enumerate(args[1:], start=1):
            if value in {"-c", "-lc", "-ec"} and index + 1 < len(args):
                if any(command_is_railway(segment, depth + 1) for segment in shell_segments(args[index + 1])):
                    return True
                break

    # These scripts perform Railway API operations. Keep the offline test helper runnable.
    for value in args[1:3]:
        normalized = value.replace("\\", "/")
        if ".claude/skills/use-railway/scripts/" in normalized and not normalized.endswith("railway-api.test.sh"):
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

    if name.lower().startswith("mcp__railway__"):
        deny("Direct Railway MCP access is disabled in this repository. Use approved human-operated procedures.")
        return 0

    if name == "Bash":
        if RAILWAY_URL.search(command) or CODE_LAUNCH.search(command):
            deny()
            return 0
        try:
            if any(command_is_railway(segment) for segment in shell_segments(command)):
                deny()
        except ValueError:
            # An unparseable command must not be allowed to reach Railway.
            if re.search(r"\brailway(?:\.exe)?\b", command, re.IGNORECASE):
                deny("Cannot safely parse a command containing a Railway executable reference; failing closed.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
