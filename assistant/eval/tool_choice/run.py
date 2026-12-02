"""Measures which MCP tool the assistant picks for each question in ``cases.jsonl``.

    E2E_ADMIN_USER=... E2E_ADMIN_PASS=... python -m eval.tool_choice.run \
        --assistant http://127.0.0.1:8791 --api http://localhost:3010 --out results.json

Runs against a local stack only. It creates one client and one freelancer account, approves them, asks
every question in a new conversation and deletes the accounts and conversations afterwards. Changes
are only ever proposed: no confirm card is approved.
"""

import argparse
import json
import os
import time
from collections.abc import Iterable, Sequence
from pathlib import Path

import httpx

CASES = Path(__file__).with_name("cases.jsonl")


def load_cases(path: Path) -> list[dict]:
    return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line.strip()]


def parse_sse(lines: Iterable[str]) -> list[tuple[str, dict]]:
    events, name = [], None
    for line in lines:
        if line.startswith("event: "):
            name = line[len("event: ") :]
        elif line.startswith("data: ") and name:
            events.append((name, json.loads(line[len("data: ") :])))
            name = None
    return events


def called_tools(events: Sequence[tuple[str, dict]]) -> list[str]:
    """Tools the model asked for, in order: reads start at once, writes arrive as confirm cards."""
    key = {"tool_start": "name", "confirm": "tool"}
    return [data[key[name]] for name, data in events if name in key]


def summarise(results: Sequence[dict]) -> dict:
    """Per tool and overall. A turn that ended in an error counts only if the tool was already called."""

    def counts(rows):
        scored = [r for r in rows if not r["error"] or r["tool"] in r["called"]]
        return {
            "cases": len(scored),
            "called": sum(r["tool"] in r["called"] for r in scored),
            "first": sum(r["called"][:1] == [r["tool"]] for r in scored),
            "errors": sum(bool(r["error"]) for r in rows),
        }

    tools = sorted({r["tool"] for r in results})
    return {
        "overall": counts(results),
        "tools": {t: counts([r for r in results if r["tool"] == t]) for t in tools},
    }


def _token(api: httpx.Client, username: str, password: str) -> str:
    reply = api.post("/api/login", json={"username": username, "password": password})
    reply.raise_for_status()
    return reply.json()["token"]


def _auth(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def _ask(assistant: httpx.Client, token: str, question: str) -> tuple[list[tuple[str, dict]], str | None]:
    try:
        with assistant.stream("POST", "/assistant/chat", json={"message": question}, headers=_auth(token)) as reply:
            reply.raise_for_status()
            events = parse_sse(reply.iter_lines())
    except httpx.HTTPError as exc:
        return [], type(exc).__name__
    error = next((data.get("code") for name, data in events if name == "error"), None)
    if error is None and not any(name == "done" for name, _ in events):
        error = "no_done"
    return events, error


def main(argv: Sequence[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--assistant", required=True)
    parser.add_argument("--api", required=True)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args(argv)
    cases = load_cases(CASES)
    admin = (os.environ["E2E_ADMIN_USER"], os.environ["E2E_ADMIN_PASS"])
    stamp = time.strftime("%H%M%S")

    with (
        httpx.Client(base_url=args.api, timeout=30) as api,
        httpx.Client(base_url=args.assistant, timeout=200) as assistant,
    ):
        admin_token = _token(api, *admin)
        accounts, created, conversations, results = {"ADMIN": admin}, [], [], []
        try:
            for role in ("CLIENT", "FREELANCER"):
                username, password = f"eval_{role.lower()}_{stamp}", f"Eval-{stamp}-pw"
                api.post(
                    "/api/register",
                    json={
                        "username": username,
                        "email": f"{username}@example.test",
                        "password": password,
                        "role": role,
                    },
                ).raise_for_status()
                created.append(username)
                api.put(
                    f"/api/user/{username}/verify",
                    headers=_auth(admin_token),
                    json={"verified": True, "reason": "Tool-choice evaluation"},
                ).raise_for_status()
                accounts[role] = (username, password)

            for number, case in enumerate(cases, 1):
                # a fresh token per question: a long run must not outlive it
                token = _token(api, *accounts[case["role"]])
                started = time.monotonic()
                events, error = _ask(assistant, token, case["question"])
                conversations += [(case["role"], d["id"]) for n, d in events if n == "conversation"]
                row = {
                    **case,
                    "called": called_tools(events),
                    "error": error,
                    "seconds": round(time.monotonic() - started, 1),
                    "answer": "".join(d.get("delta", "") for n, d in events if n == "text"),
                }
                results.append(row)
                args.out.write_text(
                    json.dumps({"summary": summarise(results), "results": results}, ensure_ascii=False, indent=1),
                    encoding="utf-8",
                )
                print(
                    f"{number}/{len(cases)} {case['id']} {row['seconds']}s "
                    f"{'ok' if case['tool'] in row['called'] else 'MISS'} {row['called']} {error or ''}",
                    flush=True,
                )
        finally:
            admin_token = _token(api, *admin)
            for role, conversation in conversations:
                if role == "ADMIN":  # the others go with their account
                    api.delete(f"/api/assistant/conversations/{conversation}", headers=_auth(admin_token))
            users = api.get("/api/user/all", headers=_auth(admin_token)).json()
            for user in users:
                if user["username"] in created:
                    status = api.delete(f"/api/user/{user['id']}", headers=_auth(admin_token)).status_code
                    print(f"removed {user['username']}: {status}")
    print(json.dumps(summarise(results)["overall"]))


if __name__ == "__main__":
    main()
