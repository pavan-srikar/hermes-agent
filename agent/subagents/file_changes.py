"""Per-child file-edit summary projected from a subagent's own transcript.

A subagent runs in its own session with its own tool calls, so its file edits
never appear in the parent turn's tool parts and the desktop's "N files changed"
card dropped them. This collects every successful ``patch`` / ``write_file`` /
``edit_file`` result from the child's conversation into rows the runtime
attaches to the child's result entry (and the batch result's
``child_file_changes``).

``patch`` results carry a unified ``diff``; ``write_file`` results carry only
``bytes_written`` / ``resolved_path`` / ``verified``, so the all-additions diff
is synthesised from ``args.content`` the same way the desktop does for a
parent's own write (the ``write_file`` result shape is never changed).
"""

from __future__ import annotations

import json
from typing import Any

FILE_EDIT_TOOLS = frozenset({"patch", "write_file", "edit_file"})

# Per-diff payload ceiling: the runtime result is also handed to the parent
# model and persisted in the async-delegation completion ledger, so one huge
# patch must not blow up either. Counts are taken from the full diff first.
MAX_DIFF_CHARS = 8000
MAX_FILES_PER_CHILD = 40
_TRUNCATED_MARKER = "\n[... diff truncated ...]"


def _parse_object(value: Any) -> dict[str, Any] | None:
    if isinstance(value, dict):
        return value
    if not isinstance(value, str):
        return None
    try:
        parsed = json.loads(value)
    except (TypeError, ValueError):
        return None
    return parsed if isinstance(parsed, dict) else None


def _first_string(record: dict[str, Any], keys: tuple[str, ...]) -> str:
    for key in keys:
        value = record.get(key)
        if isinstance(value, str) and value.strip():
            return value.strip()
    return ""


def _path_from(args: dict[str, Any], result: dict[str, Any]) -> str:
    return _first_string(args, ("path", "file", "filepath")) or _first_string(
        result, ("path", "file", "filepath", "resolved_path")
    )


def diff_line_stats(diff: str) -> tuple[int, int]:
    """``(added, removed)`` lines, mirroring the desktop's countDiffLineStats."""
    added = removed = 0
    for line in diff.split("\n"):
        if line.startswith("+") and not line.startswith("+++"):
            added += 1
        elif line.startswith("-") and not line.startswith("---"):
            removed += 1
    return added, removed


def _truncate_diff(diff: str) -> str:
    if len(diff) <= MAX_DIFF_CHARS:
        return diff
    return diff[:MAX_DIFF_CHARS].rstrip() + _TRUNCATED_MARKER


def written_file_diff(path: str, content: str) -> str:
    """All-additions unified diff for a landed ``write_file`` (same shape as desktop)."""
    body = content.removesuffix("\n")
    lines = body.split("\n")
    added = "\n".join(f"+{line}" for line in lines)
    return f"--- /dev/null\n+++ b/{path}\n@@ -0,0 +1,{len(lines)} @@\n{added}"


def _result_succeeded(result: dict[str, Any]) -> bool:
    if result.get("error"):
        return False
    if result.get("success") is False or result.get("ok") is False:
        return False
    return True


def _diff_sections(diff: str) -> list[tuple[str, str]]:
    """Split a unified diff into ``(path_from_header, section)`` pairs."""
    sections: list[list[str]] = []
    for line in diff.splitlines():
        if line.startswith("--- ") and sections:
            sections.append([line])
        elif sections:
            sections[-1].append(line)
        else:
            sections.append([line])
    out: list[tuple[str, str]] = []
    for lines in sections:
        section = "\n".join(lines)
        if not section.strip():
            continue
        header = next((line[4:].strip() for line in lines if line.startswith("+++ ")), "")
        path = header.removeprefix("b/")
        out.append((path, section))
    return out


def _entry(path: str, diff: str) -> dict[str, Any]:
    added, removed = diff_line_stats(diff)
    return {"path": path, "added": added, "removed": removed, "diff": _truncate_diff(diff)}


def _raw_diff(result: dict[str, Any]) -> str:
    for key in ("inline_diff", "diff"):
        value = result.get(key)
        if isinstance(value, str) and value.strip():
            return value
    return ""


def _changes_from_call(tool: str, args: dict[str, Any], result: dict[str, Any]) -> list[dict[str, Any]]:
    if not _result_succeeded(result):
        return []
    raw_diff = _raw_diff(result)
    path = _path_from(args, result)
    if tool == "write_file" and not raw_diff:
        content = args.get("content")
        if not path or not isinstance(content, str) or not content:
            return []
        return [_entry(path, written_file_diff(path, content))]
    if not raw_diff:
        return []
    sections = _diff_sections(raw_diff)
    if len(sections) <= 1:
        target = (sections[0][0] if sections and sections[0][0] else "") or path
        return [_entry(target, raw_diff)] if target else []
    return [_entry(header_path or path, section) for header_path, section in sections if header_path or path]


def child_file_changes_from_event(evt: dict[str, Any]) -> list[dict[str, Any]]:
    """Per-subagent file edits carried by a finished async delegation event."""
    raw_results = evt.get("results")
    results = [r for r in raw_results if isinstance(r, dict)] if isinstance(raw_results, list) else [evt]
    groups: list[dict[str, Any]] = []
    for result in results:
        files = result.get("file_changes")
        if isinstance(files, list) and files:
            groups.append({"subagent_id": str(result.get("subagent_id") or ""),
                           "task_index": result.get("task_index"), "files": files})
    return groups


def collect_file_changes(messages: Any) -> list[dict[str, Any]]:
    """``[{path, added, removed, diff}]`` for a child's successful file edits, first-touched order.

    Repeated edits to one path fold into a single row (counts summed, diffs
    concatenated), matching the card's one-row-per-file presentation.
    """
    if not isinstance(messages, list):
        return []
    calls: dict[str, tuple[str, dict[str, Any]]] = {}
    by_path: dict[str, dict[str, Any]] = {}
    for msg in messages:
        if not isinstance(msg, dict):
            continue
        if msg.get("role") == "assistant":
            for call in msg.get("tool_calls") or []:
                if not isinstance(call, dict):
                    continue
                function = call.get("function") or {}
                call_id = call.get("id")
                name = function.get("name")
                if isinstance(call_id, str) and isinstance(name, str) and name in FILE_EDIT_TOOLS:
                    calls[call_id] = (name, _parse_object(function.get("arguments")) or {})
            continue
        if msg.get("role") != "tool":
            continue
        call = calls.get(msg.get("tool_call_id") or "")
        if call is None:
            continue
        result = _parse_object(msg.get("content"))
        if result is None:
            continue
        for change in _changes_from_call(call[0], call[1], result):
            existing = by_path.get(change["path"])
            if existing is None:
                if len(by_path) < MAX_FILES_PER_CHILD:
                    by_path[change["path"]] = dict(change)
                continue
            existing["added"] += change["added"]
            existing["removed"] += change["removed"]
            existing["diff"] = f'{existing["diff"]}\n{change["diff"]}' if existing.get("diff") else change["diff"]
    return list(by_path.values())
