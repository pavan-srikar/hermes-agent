"""Subagent file edits reach the delegate_task result and background metadata.

The desktop's "N files changed" card derives rows from the parent turn's tool
parts; a child's own patch/write_file results never appear there, so the runtime
projects them into `child_file_changes` on the result (and the background
completion's display metadata) for the card to fold in.
"""

from __future__ import annotations

import json
import threading
import time
from types import SimpleNamespace

from agent.subagents.batch import _Batch, _execute_and_aggregate
from agent.subagents.file_changes import collect_file_changes

PATCH_DIFF = "--- a/docs/README.md\n+++ b/docs/README.md\n@@ -1 +1,3 @@\n a\n+b\n+c"
WRITE_DIFF = "--- /dev/null\n+++ b/docs/NEW.md\n@@ -0,0 +1,2 @@\n+one\n+two"


def _call(call_id: str, name: str, args: dict) -> dict:
    return {"id": call_id, "type": "function", "function": {"name": name, "arguments": json.dumps(args)}}


def _edit_messages(extra: list[dict] | None = None) -> list[dict]:
    return [
        {
            "role": "assistant",
            "tool_calls": [
                _call("c1", "patch", {"path": "docs/README.md", "old_string": "a", "new_string": "b\nc"}),
                _call("c2", "write_file", {"path": "docs/NEW.md", "content": "one\ntwo\n"}),
                _call("c3", "patch", {"path": "docs/MISS.md", "old_string": "x", "new_string": "y"}),
                *(extra or []),
            ],
        },
        {"role": "tool", "tool_call_id": "c1", "content": json.dumps({"success": True, "diff": PATCH_DIFF})},
        {
            "role": "tool",
            "tool_call_id": "c2",
            "content": json.dumps({"bytes_written": 8, "verified": True, "resolved_path": "/abs/docs/NEW.md"}),
        },
        {"role": "tool", "tool_call_id": "c3", "content": json.dumps({"success": False, "error": "Could not find x"})},
    ]


def test_collect_file_changes_counts_patch_and_write_file():
    rows = collect_file_changes(_edit_messages())

    assert [row["path"] for row in rows] == ["docs/README.md", "docs/NEW.md"]
    assert rows[0]["added"] == 2 and rows[0]["removed"] == 0
    assert rows[0]["diff"] == PATCH_DIFF
    assert rows[1]["added"] == 2 and rows[1]["removed"] == 0
    assert rows[1]["diff"] == WRITE_DIFF


def test_collect_file_changes_sums_repeated_edits_to_one_path():
    messages = _edit_messages([
        _call("c4", "patch", {"path": "docs/README.md", "old_string": "b", "new_string": "d"}),
    ])
    messages.append({"role": "tool", "tool_call_id": "c4", "content": json.dumps({"success": True, "diff": PATCH_DIFF})})

    rows = collect_file_changes(messages)

    assert len(rows) == 2
    assert rows[0]["path"] == "docs/README.md"
    assert rows[0]["added"] == 4
    assert rows[0]["diff"].count("+++ b/docs/README.md") == 2


class _EditingChild:
    """Minimal worker double whose transcript edited two files."""

    def __init__(self, session_id: str) -> None:
        self.tool_progress_callback = None
        self._credential_pool = None
        self._delegate_saved_tool_names = []
        self._delegate_role = "leaf"
        self._delegate_depth = 1
        self._subagent_id = "sa-0-abc"
        self.session_id = session_id

    def run_conversation(self, **_kwargs):
        return {"final_response": "DONE", "completed": True, "api_calls": 1, "messages": _edit_messages()}

    def get_activity_summary(self):
        return {"api_call_count": 1, "current_tool": None, "last_activity_ts": 1000.0, "max_iterations": 50}

    def hard_interrupt(self, *_args, **_kwargs):
        pass

    def close(self):
        pass


def _parent():
    return SimpleNamespace(
        session_id="parent",
        _current_task_id=None,
        _active_children=[],
        _active_children_lock=threading.Lock(),
        _touch_activity=lambda _desc: None,
        _interrupt_requested=False,
    )


def _batch():
    return _Batch(
        task_list=[{"goal": "edit docs"}],
        children=[(0, {"goal": "edit docs"}, _EditingChild("child"))],
        parent_agent=_parent(),
        creds={"model": "test"},
        context=None,
        top_role="leaf",
        max_children=1,
        live_deleg_id="deleg_files1",
        live_writers=[None],
        live_paths=[],
        origin_wake_sid="",
        origin_ui_session_id="",
        origin_owner_transport=None,
        origin_owner_session_record=None,
        origin_session_history_delivery=False,
        overall_start=time.monotonic(),
    )


def test_delegate_result_carries_child_file_changes(monkeypatch):
    monkeypatch.setattr("agent.subagents.child_run._get_child_timeout", lambda: None)
    monkeypatch.setattr("agent.subagents.child_run._get_worktree_isolation", lambda: False)

    combined = _execute_and_aggregate(_batch())

    groups = combined["child_file_changes"]
    assert len(groups) == 1
    assert groups[0]["subagent_id"] == "sa-0-abc"
    assert groups[0]["task_index"] == 0
    files = groups[0]["files"]
    assert [(f["path"], f["added"], f["removed"]) for f in files] == [
        ("docs/README.md", 2, 0),
        ("docs/NEW.md", 2, 0),
    ]
    assert files[1]["diff"] == WRITE_DIFF
    # The per-child entry keeps its own rows for the background completion event.
    assert combined["results"][0]["file_changes"] == files


def test_background_display_metadata_carries_child_file_changes():
    from tui_gateway.session_notifications import _async_delegation_display_metadata

    event = {
        "type": "async_delegation",
        "delegation_id": "deleg_files1",
        "goals": ["edit docs"],
        "results": [{
            "task_index": 0, "status": "completed", "subagent_id": "sa-0-abc",
            "file_changes": [
                {"path": "docs/README.md", "added": 2, "removed": 0, "diff": PATCH_DIFF},
                {"path": "docs/NEW.md", "added": 2, "removed": 0, "diff": WRITE_DIFF},
            ],
        }],
    }

    metadata = _async_delegation_display_metadata(event)

    assert metadata["child_file_changes"] == [{
        "subagent_id": "sa-0-abc", "task_index": 0,
        "files": event["results"][0]["file_changes"],
    }]


def test_gateway_local_completion_card_carries_child_file_changes():
    from gateway.run_notifications_ownership import _local_completion_card

    event = {
        "type": "async_delegation",
        "delegation_id": "deleg_files2",
        "goal": "edit docs",
        "results": [{
            "task_index": 0, "status": "completed", "subagent_id": "sa-0-abc",
            "file_changes": [
                {"path": "docs/README.md", "added": 2, "removed": 0, "diff": PATCH_DIFF},
            ],
        }],
    }

    card = _local_completion_card(event)

    assert card["display_kind"] == "async_delegation_complete"
    assert card["child_file_changes"] == [{
        "subagent_id": "sa-0-abc", "task_index": 0,
        "files": event["results"][0]["file_changes"],
    }]
    assert _local_completion_card({"type": "async_delegation", "goal": "none", "results": []}).get(
        "child_file_changes"
    ) is None


def test_gateway_automation_metadata_accepts_and_rejects_child_file_changes():
    import pytest

    from gateway.session_automation import admission_display, automation_display_metadata
    from persistence.core.errors import AuthorityRefusal

    changes = [{
        "subagent_id": "sa-0-abc", "task_index": 0,
        "files": [{"path": "docs/README.md", "added": 2, "removed": 0, "diff": PATCH_DIFF}],
    }]
    metadata = automation_display_metadata({"display_kind": "async_delegation_complete",
                                            "display_text": "Subagent Task Completed: edit docs",
                                            "child_file_changes": changes})
    assert metadata["child_file_changes"] == changes

    with pytest.raises(AuthorityRefusal):
        automation_display_metadata({"display_kind": "async_delegation_complete",
                                     "display_text": "Subagent Task Completed: edit docs",
                                     "child_file_changes": [{"files": [{"path": 1}]}]})

    payload = {"text": "notice", "local_automation_v1": {
        "display_kind": "async_delegation_complete",
        "display_text": "Subagent Task Completed: edit docs",
        "child_file_changes": changes,
    }}
    assert admission_display(payload)["child_file_changes"] == changes


def test_gateway_producer_card_keeps_child_file_changes_on_the_internal_event():
    from types import SimpleNamespace

    from gateway.response_filters import _producer_card

    changes = [{"subagent_id": "sa-0-abc", "files": [{"path": "docs/README.md", "added": 2, "removed": 0}]}]
    event = SimpleNamespace(internal=True, metadata={
        "display_kind": "async_delegation_complete", "display_text": "Subagent Task Completed: edit docs",
        "child_file_changes": changes,
    })
    assert _producer_card(event) == {"display_text": "Subagent Task Completed: edit docs",
                                     "child_file_changes": changes}
