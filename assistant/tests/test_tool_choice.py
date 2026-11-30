import json
from collections import Counter

from app.policy import classified_tools, is_allowed
from eval.tool_choice.run import CASES, called_tools, load_cases, parse_sse, summarise


def test_every_tool_has_two_cases_for_a_role_that_may_use_it():
    cases = load_cases(CASES)
    counts = Counter(c["tool"] for c in cases)

    assert [t for t in classified_tools() if counts[t] < 2] == []
    assert [c["id"] for c in cases if not is_allowed(c["tool"], c["role"])] == []
    assert len({c["id"] for c in cases}) == len(cases)
    assert len({c["question"] for c in cases}) == len(cases)


def test_called_tools_keeps_order_and_counts_confirm_cards():
    stream = "".join(
        f"event: {name}\ndata: {json.dumps(data)}\n\n"
        for name, data in [
            ("tool_start", {"id": "1", "name": "my_projects"}),
            ("tool_result", {"id": "1", "status": "ok"}),
            ("confirm", {"id": "a", "tool": "decide_application"}),
            ("done", {}),
        ]
    )

    assert called_tools(parse_sse(stream.splitlines())) == ["my_projects", "decide_application"]


def test_summary_counts_expected_tool_called_and_called_first():
    results = [
        {"tool": "get_project", "called": ["my_projects", "get_project"], "error": None},
        {"tool": "get_project", "called": [], "error": None},
        {"tool": "whoami", "called": ["whoami"], "error": None},
        {"tool": "whoami", "called": [], "error": "llm_error"},
    ]

    summary = summarise(results)

    assert summary["overall"] == {"cases": 3, "called": 2, "first": 1, "errors": 1}
    assert summary["tools"]["get_project"] == {"cases": 2, "called": 1, "first": 0, "errors": 0}
    assert summary["tools"]["whoami"] == {"cases": 1, "called": 1, "first": 1, "errors": 1}
