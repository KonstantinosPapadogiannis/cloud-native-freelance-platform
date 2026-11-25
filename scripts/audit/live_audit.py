#!/usr/bin/env python3
"""Live audit of ErgoHub permissions, lifecycle and notifications.

Runs every check from the redesign audit (tables A1-A4) against a running
stack and prints a Markdown table: check id, what is tested, the expected
secure behaviour, the observed HTTP status and evidence, and a verdict.

Each run creates its own throwaway accounts (audit_<role>_<run>) so it never
touches existing users. An ADMIN token is needed to approve those accounts:
pass ADMIN_USER/ADMIN_PASS, or leave them unset and the script uses the
self-registration flaw (A-01) to obtain one, which only works until that
flaw is fixed.

Usage: python3 scripts/audit/live_audit.py [--api http://localhost:8088/api]
Only the Python standard library is used.
"""

from __future__ import annotations

import argparse
import json
import os
import time
import urllib.error
import urllib.request
import uuid
import urllib.parse

PASSWORD = "Audit-pass-1"
RESULTS: list[tuple[str, str, str, str, str]] = []


class Api:
    def __init__(self, base: str):
        self.base = base.rstrip("/")

    def call(self, method, path, token=None, body=None, raw=None, ctype=None):
        """Return (status, parsed_json_or_text, raw_bytes). Never raises on HTTP errors."""
        headers = {}
        data = None
        if token:
            headers["Authorization"] = f"Bearer {token}"
        if raw is not None:
            data = raw
            headers["Content-Type"] = ctype
        elif body is not None:
            data = body if isinstance(body, bytes) else json.dumps(body).encode()
            headers["Content-Type"] = ctype or "application/json"
        req = urllib.request.Request(self.base + path, data=data, method=method, headers=headers)
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                status, payload = r.status, r.read()
        except urllib.error.HTTPError as e:
            status, payload = e.code, e.read()
        except urllib.error.URLError as e:
            return 0, str(e), b""
        try:
            parsed = json.loads(payload) if payload else None
        except ValueError:
            parsed = payload.decode(errors="replace")
        except RecursionError:  # the raw JPA entities serialise as near-infinite nested JSON
            parsed = "<recursive JSON>"
        return status, parsed, payload


def record(cid, what, expected, status, evidence, ok):
    verdict = "OK" if ok else "FAIL"
    RESULTS.append((cid, what, expected, f"{status} {evidence}".strip(), verdict))


def multipart(fields: dict[str, str], files: dict[str, tuple[str, bytes, str]]):
    boundary = uuid.uuid4().hex
    out = b""
    for k, v in fields.items():
        out += f"--{boundary}\r\nContent-Disposition: form-data; name=\"{k}\"\r\n\r\n{v}\r\n".encode()
    for k, (fname, content, ct) in files.items():
        out += (f"--{boundary}\r\nContent-Disposition: form-data; name=\"{k}\"; filename=\"{fname}\"\r\n"
                f"Content-Type: {ct}\r\n\r\n").encode() + content + b"\r\n"
    out += f"--{boundary}--\r\n".encode()
    return out, f"multipart/form-data; boundary={boundary}"


def unread(api, token):
    s, body, _ = api.call("GET", "/notifications/unread-count", token)
    if s != 200:
        return None
    return body if isinstance(body, int) else (body or {}).get("count", body)


def notifications(api, token):
    s, body, _ = api.call("GET", "/notifications", token)
    return body if s == 200 and isinstance(body, list) else []


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--api", default=os.environ.get("ERGOHUB_API", "http://localhost:8088/api"))
    args = ap.parse_args()
    api = Api(args.api)
    run = time.strftime("%H%M%S")
    u = {k: f"audit_{k}_{run}" for k in ("ca", "cb", "fa", "fb", "fc", "adm")}

    def register(name, role, extra=None):
        body = {"username": name, "email": f"{name}@audit.local", "password": PASSWORD, "role": role}
        body.update(extra or {})
        return api.call("POST", "/register", body=body)

    def login(name):
        s, b, _ = api.call("POST", "/login", body={"username": name, "password": PASSWORD})
        return b.get("token") if s == 200 and isinstance(b, dict) else None

    # ---------- A-01 self-registration as ADMIN and approval bypass ----------
    s, b, _ = register(u["adm"], "ADMIN")
    reg_token = b.get("token") if isinstance(b, dict) else None
    record("A-01", "Register with role=ADMIN", "400/403, ADMIN not selectable", s,
           "token returned" if reg_token else "", s in (400, 403))
    s_login = api.call("POST", "/login", body={"username": u["adm"], "password": PASSWORD})[0]
    s, b, _ = api.call("GET", "/user/all", reg_token)
    record("A-02", "Unapproved account uses the token from /register (GET /user/all)",
           "401/403 until an admin approves", s,
           f"login={s_login}; {len(b) if isinstance(b, list) else '?'} users listed", s in (401, 403))

    admin = reg_token
    if os.environ.get("ADMIN_USER"):
        s, b, _ = api.call("POST", "/login", body={"username": os.environ["ADMIN_USER"],
                                                   "password": os.environ.get("ADMIN_PASS", "")})
        admin = b.get("token") if s == 200 and isinstance(b, dict) else None
    if not admin:
        raise SystemExit("no admin token: set ADMIN_USER/ADMIN_PASS (A-01 is fixed)")

    register(u["cb"] + "x", "CLIENT", {"verified": True, "isVerified": True})
    s2 = api.call("POST", "/login", body={"username": u["cb"] + "x", "password": PASSWORD})[0]
    record("A-03", "Register with verified=true in the body", "account stays unapproved", s2,
           "login status after register", s2 != 200)

    # duplicate username
    s, b, _ = register(u["cb"] + "x", "CLIENT")
    record("A-04", "Register an existing username", "409 with a clear code", s,
           (b if isinstance(b, str) else json.dumps(b))[:60] if b else "empty body", s == 409)
    s, b, _ = register(u["cb"] + "x", "CLIENT", {"email": f"other_{run}@audit.local"})
    record("A-04b", "Register an existing username with a new email", "409", s,
           "token returned" if isinstance(b, dict) and b.get("token") else "", s == 409)
    s, b, _ = api.call("POST", "/register", body={"username": "", "email": "x", "password": "", "role": "CLIENT"})
    record("A-05", "Register with empty username/password, invalid email", "400 validation", s, "", s == 400)

    # admin notification for new user
    adm_before = unread(api, admin)

    for k, role in (("ca", "CLIENT"), ("cb", "CLIENT"), ("fa", "FREELANCER"), ("fb", "FREELANCER"), ("fc", "FREELANCER")):
        register(u[k], role)
    adm_after = unread(api, admin)
    record("N-01", "Admins notified about new users awaiting approval", "admin unread count rises",
           200, f"admin unread {adm_before} -> {adm_after}", (adm_after or 0) > (adm_before or 0))

    s_pending = api.call("POST", "/login", body={"username": u["ca"], "password": PASSWORD})
    record("A-06", "Login of an unapproved account", "403 with code ACCOUNT_PENDING", s_pending[0],
           f"body={str(s_pending[1])[:40] or 'empty'}",
           s_pending[0] == 403 and "ACCOUNT_PENDING" in str(s_pending[1]))

    for k in ("ca", "cb", "fa", "fb", "fc"):
        s, b, raw = api.call("PUT", f"/user/{u[k]}/verify", admin, body={"verified": True, "reason": "audit"})
    record("A-07", "Verify response body (PUT /user/{u}/verify)", "DTO without password", s,
           "password hash in body" if b'"password"' in raw else "no password field",
           s == 200 and b'"password"' not in raw)
    t = {k: login(u[k]) for k in ("ca", "cb", "fa", "fb", "fc")}
    missing = [k for k, v in t.items() if not v]
    if missing:
        raise SystemExit(f"could not log in audit accounts {missing}")
    n_fa = notifications(api, t["fa"])
    record("N-02", "User notified in-app when the account is approved", ">=1 notification",
           200, f"{len(n_fa)} notifications for new freelancer", len(n_fa) >= 1)

    # ---------- projects: create, validate, approve ----------
    def post_project(token, title, desc="Audit project", budget=500, deadline="2027-06-30"):
        return api.call("POST", "/project/post", token,
                        body={"title": title, "description": desc, "budget": budget, "deadline": deadline})

    adm_before = unread(api, admin)
    s, p1, _ = post_project(t["ca"], f"Audit P1 {run}")
    p1id = p1["id"]
    adm_after = unread(api, admin)
    record("N-03", "Admins notified about a new project awaiting approval", "admin unread rises",
           s, f"admin unread {adm_before} -> {adm_after}", (adm_after or 0) > (adm_before or 0))
    p2id = post_project(t["ca"], f"Audit P2 {run}")[1]["id"]
    p3id = post_project(t["ca"], f"Audit P3 pending {run}")[1]["id"]
    p4id = post_project(t["ca"], f"Audit P4 delete {run}")[1]["id"]
    p5id = post_project(t["ca"], f"Audit P5 open {run}")[1]["id"]
    p6id = post_project(t["ca"], f"Audit P6 hijack {run}")[1]["id"]

    def my_project(token, pid):
        s_, lst, _ = api.call("GET", "/project/my-projects", token)
        return next((x for x in lst if x.get("id") == pid), None) if isinstance(lst, list) else None

    for cid, kw, label in (
        ("V-01", {"title": ""}, "empty title"),
        ("V-02", {"budget": -50}, "negative budget"),
        ("V-03", {"deadline": "2020-01-01"}, "deadline in the past"),
        ("V-04", {"desc": "x" * 300}, "description of 300 chars"),
    ):
        args_ = {"title": f"Audit V {run}", **kw}
        s, b, _ = post_project(t["ca"], **args_)
        expected = "200 (stored)" if cid == "V-04" else "400 validation"
        ok = (s == 200) if cid == "V-04" else (s == 400)
        record(cid, f"Post project with {label}", expected, s, "", ok)

    s, b, _ = post_project(admin, f"Audit admin post {run}")
    record("P-01", "ADMIN posts a project", "403", s, "", s == 403)
    s, b, _ = post_project(t["fa"], f"Audit freelancer post {run}")
    record("P-02", "FREELANCER posts a project", "403", s, "", s == 403)

    ca_unread = unread(api, t["ca"])
    s, b, raw = api.call("PUT", f"/project/{p1id}/approve", admin, body={"reason": "audit"})
    record("P-03", "Approve response body", "DTO, no password hash", s,
           f"{len(raw)} bytes, password hash {'present' if b'password' in raw else 'absent'}",
           s == 200 and b"password" not in raw)
    api.call("PUT", f"/project/{p4id}/approve", admin, body={"reason": "audit"})
    api.call("PUT", f"/project/{p5id}/approve", admin, body={"reason": "audit"})
    api.call("PUT", f"/project/{p2id}/deny", admin, body=b'{"reason":"audit"}')
    ca_unread2 = unread(api, t["ca"])
    record("N-04", "Client notified when a project is approved / denied", "client unread +2",
           200, f"client unread {ca_unread} -> {ca_unread2}", (ca_unread2 or 0) >= (ca_unread or 0) + 2)

    s, b, _ = api.call("PUT", f"/project/{p2id}/approve", t["ca"], body={"reason": "audit"})
    record("P-04", "CLIENT approves own project", "403", s, "", s == 403)

    s, b, raw = api.call("GET", f"/project/id/{p1id}", t["fb"])
    record("P-05", "GET /project/id/{id} body", "DTO, no password hash", s,
           f"{len(raw)} bytes, password {'present' if b'password' in raw else 'absent'}",
           s == 200 and b"password" not in raw)
    s, b, _ = api.call("GET", f"/project/id/{p3id}", t["fb"])
    record("P-06", "FREELANCER reads a PENDING project by id", "403/404", s, "", s in (403, 404))
    s, b, _ = api.call("GET", "/project/title/" + urllib.request.quote(f"Audit P3 pending {run}"), t["fa"])
    leaked = isinstance(b, list) and any(x.get("id") == p3id for x in b) or (isinstance(b, dict) and b.get("id") == p3id)
    record("P-07", "FREELANCER search by title returns a PENDING project", "not returned", s,
           "PENDING project returned" if leaked else "not returned", not leaked)
    s, b, _ = api.call("GET", "/project/title/" + urllib.request.quote(f"Audit P2 {run}"), t["fa"])
    leaked = isinstance(b, list) and any(x.get("id") == p2id for x in b) or (isinstance(b, dict) and b.get("id") == p2id)
    record("P-08", "FREELANCER search by title returns a DENIED project", "not returned", s,
           "DENIED project returned" if leaked else "not returned", not leaked)

    s, b, _ = api.call("GET", "/project/my-projects", t["ca"])
    record("P-09", "CLIENT lists own projects (JPQL ordering query)", "200", s,
           f"{len(b) if isinstance(b, list) else '?'} projects", s == 200)
    s, b, _ = api.call("GET", "/project/client/stats", t["ca"])
    record("P-10", "CLIENT stats endpoint", "200", s, json.dumps(b)[:70] if b else "", s == 200)
    s, b, _ = api.call("GET", "/project/freelancer/my-projects", t["fa"])
    record("P-11", "GET /project/freelancer/my-projects used by FreelancerServices.jsx", "200", s, "", s == 200)

    # edit / delete someone else's project (P6 is a throwaway so the main flow is untouched)
    s, users, _ = api.call("GET", "/user/all", admin)
    cb_id = next((x["id"] for x in users if x.get("username") == u["cb"]), None) if isinstance(users, list) else None
    s, b, _ = api.call("PUT", f"/project/{p6id}", t["cb"],
                       body={"title": "hijacked", "description": "x", "budget": 1, "deadline": "2027-01-01",
                             "projectStatus": "APPROVED", "client": {"id": cb_id}})
    record("P-12", "CLIENT B edits CLIENT A's project, body sets client=B", "403", s, "", s == 403)
    in_a = my_project(t["ca"], p6id)
    in_b = my_project(t["cb"], p6id)
    record("P-13", "Effect of P-12 on the stored project", "unchanged, still owned by A", 200,
           f"in A's list: {bool(in_a)}; in B's list: {bool(in_b)}; title={((in_b or in_a) or {}).get('title')!r}; "
           f"status={((in_b or in_a) or {}).get('projectStatus')}",
           bool(in_a) and not in_b and in_a.get("title") != "hijacked")
    s, b, _ = api.call("DELETE", f"/project/{p4id}", t["cb"])
    record("P-14", "CLIENT B deletes CLIENT A's project", "403", s, "", s == 403)

    # ---------- applications ----------
    ca_unread = unread(api, t["ca"])
    s, a_fa, _ = api.call("POST", f"/project/{p1id}/apply/{u['fa']}", t["fa"], body=b"Cover letter from fa",
                          ctype="text/plain")
    a_fa_id = a_fa.get("id") if isinstance(a_fa, dict) else None
    record("AP-01", "FREELANCER A applies to an APPROVED project", "201", s, f"application {a_fa_id}", s == 201)
    ca_unread2 = unread(api, t["ca"])
    record("N-05", "Client notified about a new application", "client unread +1", 200,
           f"{ca_unread} -> {ca_unread2}", (ca_unread2 or 0) > (ca_unread or 0))

    s, b, _ = api.call("POST", f"/project/{p1id}/apply/{u['fa']}", t["fa"], body=b"again", ctype="text/plain")
    record("AP-02", "FREELANCER A applies twice to the same project", "409", s, "", s == 409)
    s, b, _ = api.call("POST", f"/project/{p1id}/apply/{u['fa']}", t["fb"], body=b"as fa", ctype="text/plain")
    record("AP-03", "FREELANCER B applies using A's username in the path", "403", s,
           f"created app for {b.get('freelancerUsername', b.get('username', '?')) if isinstance(b, dict) else ''}",
           s == 403)
    s, b, _ = api.call("POST", f"/project/{p3id}/apply/{u['fb']}", t["fb"], body=b"pending", ctype="text/plain")
    record("AP-04", "Apply to a PENDING project", "409", s, "", s == 409)
    s, b, _ = api.call("POST", f"/project/{p2id}/apply/{u['fb']}", t["fb"], body=b"denied", ctype="text/plain")
    record("AP-05", "Apply to a DENIED project", "409", s, "", s == 409)

    pdf = b"%PDF-1.4\n% audit cv\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n"
    body, ct = multipart({"coverLetter": "fb with cv"}, {"cvFile": ("audit-cv.pdf", pdf, "application/pdf")})
    s, a_fb, _ = api.call("POST", f"/project/{p1id}/apply/{u['fb']}/with-cv", t["fb"], raw=body, ctype=ct)
    a_fb_id = a_fb.get("id") if isinstance(a_fb, dict) else None
    record("AP-06", "FREELANCER B applies with a CV", "201", s, f"application {a_fb_id}", s == 201)

    s, b, raw = api.call("GET", f"/application/{a_fb_id}/download-cv")
    record("AP-07", "Download CV without any token", "401", s,
           f"{len(raw)} bytes, starts {raw[:8]!r}", s == 401)
    s, b, raw = api.call("GET", f"/application/{a_fb_id}/download-cv", t["cb"])
    record("AP-08", "Unrelated CLIENT B downloads the CV", "403", s, f"{len(raw)} bytes", s == 403)

    s, b, _ = api.call("GET", f"/client/{u['ca']}/my-applications", t["cb"])
    record("AP-09", "CLIENT B reads CLIENT A's applications via the path", "403", s,
           f"{len(b) if isinstance(b, list) else '?'} applications", s == 403)
    s, b, _ = api.call("GET", f"/freelancer/{u['fa']}/my-applications", t["fb"])
    record("AP-10", "FREELANCER B reads FREELANCER A's applications via the path", "403", s,
           f"{len(b) if isinstance(b, list) else '?'} applications", s == 403)
    s, b, _ = api.call("GET", f"/project/{p1id}", t["cb"])
    record("AP-11", "CLIENT B lists applications of A's project (GET /api/project/{id})", "403/405 (no such read)", s,
           f"{len(b) if isinstance(b, list) else '?'} applications", s in (403, 404, 405))

    s, b, _ = api.call("PUT", f"/application/{a_fb_id}/reject", t["cb"])
    record("AP-12", "CLIENT B rejects an application on A's project", "403", s,
           f"status now {b.get('status') if isinstance(b, dict) else ''}", s == 403)

    api.call("POST", f"/project/{p1id}/apply/{u['fc']}", t["fc"], body=b"fc stays pending", ctype="text/plain")
    fc_before = len(notifications(api, t["fc"]))
    s, b, _ = api.call("PUT", f"/application/{a_fa_id}/approve", t["ca"])
    record("AP-13", "CLIENT A accepts FREELANCER A", "200", s, "", s == 200)
    fc_after = len(notifications(api, t["fc"]))
    s, fc_apps, _ = api.call("GET", f"/freelancer/{u['fc']}/my-applications", t["fc"])
    fc_status = [x.get("status") or x.get("applicationStatus") for x in fc_apps] if isinstance(fc_apps, list) else "?"
    record("N-06", "Pending applicant C notified when auto-rejected", "FREELANCER C +1 notification", 200,
           f"fc notifications {fc_before} -> {fc_after}; fc applications {fc_status}", fc_after > fc_before)
    st = (my_project(t["ca"], p1id) or {}).get("projectStatus")
    record("AP-14", "Project state after acceptance", "IN_PROGRESS", 200, f"status={st}", st == "IN_PROGRESS")

    # ---------- chat ----------
    fa_unread = unread(api, t["fa"])
    s, b, _ = api.call("POST", f"/chat/{p1id}/send", t["ca"], body={"content": "Hello from client <b>bold</b>"})
    record("C-01", "Client sends a chat message on an IN_PROGRESS project", "200", s, "", s == 200)
    record("N-07", "Recipient notified about a new message", "freelancer unread +1", 200,
           f"{fa_unread} -> {unread(api, t['fa'])}", (unread(api, t["fa"]) or 0) > (fa_unread or 0))
    s, b, _ = api.call("GET", f"/chat/{p1id}/messages", t["cb"])
    record("C-02", "Unrelated CLIENT B reads the chat", "403", s,
           f"{len(b) if isinstance(b, list) else '?'} messages", s == 403)
    s, b, _ = api.call("GET", f"/chat/{p1id}/messages", t["fb"])
    record("C-03", "Rejected FREELANCER B reads the chat", "403", s,
           f"{len(b) if isinstance(b, list) else '?'} messages", s == 403)
    s, b, _ = api.call("POST", f"/chat/{p1id}/send", t["cb"], body={"content": "intruder"})
    record("C-04", "Unrelated CLIENT B sends a chat message", "403", s, "", s == 403)
    s, b, _ = api.call("POST", f"/chat/{p3id}/send", t["ca"], body={"content": "no freelancer yet"})
    code = b.get("code") if isinstance(b, dict) else None
    record("C-05", "Send on a project without an assigned freelancer", "409 CHAT_UNAVAILABLE", s,
           f"code={code!r}", s == 409 and code == "CHAT_UNAVAILABLE")
    s, b, _ = api.call("GET", f"/chat/{p1id}/messages", t["fa"])
    ts = b[-1].get("timestamp") if isinstance(b, list) and b else None
    record("C-06", "Message timestamp format", "ISO-8601 with offset (UTC)", s, f"timestamp={ts!r}",
           isinstance(ts, str) and (ts.endswith("Z") or "+" in ts))
    api.call("POST", f"/chat/{p1id}/send", t["fa"], body={"content": "Reply from freelancer"})
    s, b, _ = api.call("GET", f"/chat/{p1id}/messages?size=1", t["fa"])
    record("C-07", "Chat history pagination (?size=1)", "1 message", s,
           f"{len(b) if isinstance(b, list) else '?'} of 2 returned", isinstance(b, list) and len(b) == 1)
    s, b, _ = api.call("GET", "/conversations", t["fa"])
    record("C-08", "Conversation list endpoint", "200", s, "", s == 200)
    s, b, _ = api.call("GET", f"/chat/{p1id}/messages?size=0", t["fa"])
    record("C-09", "Invalid page size (?size=0)", "400", s, "", s == 400)

    # ---------- complete ----------
    s, b, _ = api.call("PUT", f"/project/{p1id}/complete", t["fb"])
    record("L-01", "Unassigned FREELANCER B completes the project", "403", s, "", s == 403)
    s, b, _ = api.call("PUT", f"/project/{p5id}/complete", t["fa"])
    record("L-02", "Complete an APPROVED (not started) project", "409", s,
           f"status after={(my_project(t['ca'], p5id) or {}).get('projectStatus')}", s == 409)
    ca_unread = unread(api, t["ca"])
    s, b, _ = api.call("PUT", f"/project/{p1id}/complete", t["fa"])
    record("L-03", "Assigned FREELANCER A completes the project", "200", s, "", s == 200)
    record("N-08", "Client notified about completion", "client unread +1", 200,
           f"{ca_unread} -> {unread(api, t['ca'])}", (unread(api, t["ca"]) or 0) > (ca_unread or 0))

    # ---------- profiles, reviews, public directory, stats (phase 2c) ----------
    s, b, _ = api.call("GET", "/public/categories")
    record("PR-01", "Anonymous category list", "200, seeded", s, f"{len(b) if isinstance(b, list) else '?'} categories",
           s == 200 and isinstance(b, list) and len(b) > 0)
    name = f"Audit Freelancer {run}"
    s, b, _ = api.call("PUT", "/me/profile", t["fa"], body={"displayName": name, "title": "Dev", "city": "Athens",
                                                            "hourlyRate": 30, "skills": ["React"], "categories": []})
    record("PR-02", "Freelancer creates a profile", "200", s, "", s == 200)
    s, b, _ = api.call("PUT", "/me/profile", t["ca"], body={"displayName": "x"})
    record("PR-03", "Client creates a freelancer profile", "403", s, "", s == 403)
    s, b, raw = api.call("GET", "/public/freelancers?q=" + urllib.parse.quote(name))
    record("PR-04", "Public list finds the profile and leaks no private field", "200, no email/password", s,
           f"total={(b or {}).get('total') if isinstance(b, dict) else '?'}",
           s == 200 and isinstance(b, dict) and b.get("total") == 1 and b"@audit.local" not in raw
           and b"password" not in raw.lower())
    s, b, _ = api.call("GET", "/public/freelancers?size=0")
    record("PR-05", "Public list with size=0", "400", s, "", s == 400)
    s, b, _ = api.call("POST", f"/projects/{p1id}/reviews", t["fb"], body={"rating": 5})
    record("PR-06", "Unrelated freelancer reviews a completed project", "403", s, "", s == 403)
    s, b, _ = api.call("POST", f"/projects/{p1id}/reviews", t["ca"], body={"rating": 6})
    record("PR-07", "Review with rating 6", "400", s, "", s == 400)
    s, b, _ = api.call("POST", f"/projects/{p1id}/reviews", t["ca"], body={"rating": 5, "comment": "Audit"})
    record("PR-08", "Client reviews the assigned freelancer", "201", s, "", s == 201)
    s, b, _ = api.call("POST", f"/projects/{p1id}/reviews", t["ca"], body={"rating": 4})
    record("PR-09", "Second review by the same author", "409 REVIEW_DUPLICATE", s,
           (b or {}).get("code", "") if isinstance(b, dict) else "", s == 409)
    s, b, raw = api.call("GET", f"/public/freelancers/{u['fa']}")
    record("PR-10", "Public profile shows the review without project details", "rating 5, no projectId", s,
           "", s == 200 and isinstance(b, dict) and b.get("reviewCount") == 1 and b"projectId" not in raw
           and b"projectTitle" not in raw)
    s, b, _ = api.call("GET", "/admin/stats", admin)
    record("PR-11", "Admin statistics", "200", s, "", s == 200 and isinstance(b, dict) and "projectsByStatus" in b)
    s, b, _ = api.call("GET", "/admin/stats", t["ca"])
    record("PR-12", "Client reads admin statistics", "403", s, "", s == 403)
    s, b, raw = api.call("GET", "/public/projects?size=50")
    record("PR-13", "Anonymous public projects list hides the client", "200, no clientUsername", s,
           "", s == 200 and isinstance(b, dict) and b"clientUsername" not in raw)
    s, b, _ = api.call("GET", "/public/projects?size=0")
    record("PR-14", "Public projects with size=0", "400", s, "", s == 400)
    s, b, _ = api.call("GET", "/freelancer/stats", t["fa"])
    record("PR-13", "Freelancer statistics", "200 with earnings", s, "",
           s == 200 and isinstance(b, dict) and b.get("completedProjects", 0) >= 1)

    # ---------- second acceptance on a separate project (it reassigns the freelancer) ----------
    p7id = post_project(t["ca"], f"Audit P7 reassign {run}")[1]["id"]
    api.call("PUT", f"/project/{p7id}/approve", admin, body={"reason": "audit"})
    a7 = api.call("POST", f"/project/{p7id}/apply/{u['fa']}", t["fa"], body=b"fa", ctype="text/plain")[1]
    b7 = api.call("POST", f"/project/{p7id}/apply/{u['fb']}", t["fb"], body=b"fb", ctype="text/plain")[1]
    api.call("PUT", f"/application/{a7['id']}/approve", t["ca"])
    s, b, _ = api.call("PUT", f"/application/{b7['id']}/approve", t["ca"])
    _, fb_proj, _ = api.call("GET", "/project/freelancer/my-projects", t["fb"])
    _, fa_proj, _ = api.call("GET", "/project/freelancer/my-projects", t["fa"])
    has = lambda lst: isinstance(lst, list) and any(x.get("id") == p7id for x in lst)
    record("AP-15", "Accept a second applicant after one is already assigned", "409", s,
           f"P7 now assigned to fa: {has(fa_proj)}, fb: {has(fb_proj)}", s == 409)

    # ---------- reports ----------
    s, rep, raw = api.call("POST", "/report", t["fb"], body={"projectId": p6id, "reason": "audit report"})
    record("R-01", "Unrelated user files a report on any project", "403", s,
           "password hash in response" if b"password" in raw else "", s == 403)
    adm_before = unread(api, admin)
    s, rep, raw = api.call("POST", "/report", t["fa"], body={"projectId": p1id, "reason": "audit report by the assigned freelancer"})
    adm_after = unread(api, admin)
    record("N-09", "Admins notified about a new report", "201 and admin unread rises", s,
           f"{adm_before} -> {adm_after}", s == 201 and (adm_after or 0) > (adm_before or 0))

    # ---------- notifications ----------
    n_ca = notifications(api, t["ca"])
    target = next((n for n in n_ca if not n.get("read", n.get("isRead", False))), n_ca[0] if n_ca else None)
    if target:
        s, b, _ = api.call("PUT", f"/notifications/{target['id']}/read", t["fb"])
        after = next((n for n in notifications(api, t["ca"]) if n["id"] == target["id"]), {})
        record("NT-01", "User B marks user A's notification as read", "403", s,
               f"A's notification read={after.get('read', after.get('isRead'))}", s == 403)
    s, b, _ = api.call("POST", "/notifications/test", t["fa"])
    record("NT-02", "Debug endpoint POST /notifications/test", "404 (removed)", s, "", s == 404)
    s, b, _ = api.call("PUT", "/notifications/999999999/read", t["fa"])
    record("NT-04", "Mark an unknown notification as read", "404", s, "", s == 404)
    sample = n_ca[0] if n_ca else {}
    record("NT-03", "Notification text is built client-side from type+params", "type + non-empty params, no message", 200,
           f"type={sample.get('type')!r} params={sample.get('params')!r} message={'message' in sample}"[:80],
           bool(sample.get("type")) and bool(sample.get("params")) and "message" not in sample)

    # ---------- misc security ----------
    s, b, _ = api.call("POST", "/test-email/send", t["fa"],
                       body={"to": "victim@audit.local", "subject": "audit", "content": "sent by a freelancer"})
    record("S-01", "FREELANCER sends arbitrary email via /test-email/send", "403/404", s, str(b)[:50] if b else "",
           s in (403, 404))
    s, b, raw = api.call("POST", "/user", admin, body={"username": f"audit_made_{run}", "email": f"made{run}@audit.local",
                                                        "password": PASSWORD, "role": "CLIENT", "verified": True})
    api.call("PUT", f"/user/audit_made_{run}/verify", admin, body={"verified": True, "reason": "audit"})
    s_login = api.call("POST", "/login", body={"username": f"audit_made_{run}", "password": PASSWORD})[0]
    record("S-02", "Admin-created user can log in (POST /api/user)", "login 200", s,
           f"login={s_login}; stored password {'plaintext' if PASSWORD.encode() in raw else 'hashed/hidden'}",
           s_login == 200)
    s, b, raw = api.call("GET", "/project/id/999999", t["ca"])
    record("S-03", "Error body for a missing project", "403/404 ProblemDetail with code", s,
           f"body={raw[:40]!r}", s in (403, 404) and b"code" in raw)
    s, b, _ = api.call("GET", "/project/available")
    record("S-04", "Unauthenticated request status", "401", s, "", s == 401)
    # revoked user's token keeps working
    api.call("PUT", f"/user/{u['cb']}/verify", admin, body={"verified": False, "reason": "audit"})
    s, b, _ = api.call("GET", "/notifications", t["cb"])
    record("S-05", "Token of a user whose approval was revoked", "401/403", s, "", s in (401, 403))
    api.call("PUT", f"/user/{u['cb']}/verify", admin, body=b"true")
    s, b, _ = api.call("GET", "/WAITING", admin)
    record("S-06", "Catch-all GET /api/{status} exists", "404 (removed)", s,
           f"{len(b) if isinstance(b, list) else ''}", s == 404)

    # ---------- output ----------
    print(f"Run {run} against {args.api}; accounts: {', '.join(u.values())}\n")
    print("| ID | Check | Expected | Observed | Verdict |")
    print("|---|---|---|---|---|")
    for row in RESULTS:
        print("| " + " | ".join(c.replace("|", "\\|") for c in row) + " |")
    fails = sum(1 for r in RESULTS if r[4] == "FAIL")
    print(f"\n{len(RESULTS)} checks, {fails} FAIL, {len(RESULTS) - fails} OK")


if __name__ == "__main__":
    main()
