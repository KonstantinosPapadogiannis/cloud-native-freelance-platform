#!/usr/bin/env python3
"""Fill a local ErgoHub stack with the demo marketplace in seed_marketplace.json and seed_history.py.

Everything goes through the public HTTP API, as the people involved would do it: no database access.
Re-running is safe: what already exists is left alone, only what is missing is created.

  ADMIN_USER=... ADMIN_PASS=... DEMO_PASS=... python3 scripts/dev/seed_marketplace.py http://localhost:3020
  ... python3 scripts/dev/seed_marketplace.py http://localhost:3020 --check    # compare only, no writes

See scripts/dev/README.md. Local demo stacks only.
"""
import argparse
import hashlib
import json
import mimetypes
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
import uuid
from datetime import date, timedelta
from pathlib import Path

from seed_history import merge

REPO = Path(__file__).resolve().parents[2]
LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1"}
# Order of the project life cycle, used to tell how far an existing project has got.
RANK = {"PENDING": 0, "APPROVED": 1, "IN_PROGRESS": 2, "COMPLETED": 3}
# The day the deadlines in the data were written for. Seeding later moves them forward by the same amount.
DATA_DATE = date(2026, 12, 4)


class SeedError(Exception):
    pass


class Api:
    def __init__(self, base):
        self.base = base.rstrip("/")
        self.writes = 0

    def call(self, method, path, token=None, body=None, files=None, fields=None):
        headers = {}
        data = None
        if token:
            headers["Authorization"] = f"Bearer {token}"
        if files is not None:
            data, headers["Content-Type"] = multipart(fields or [], files)
        elif body is not None:
            data = json.dumps(body).encode()
            headers["Content-Type"] = "application/json"
        request = urllib.request.Request(self.base + path, data=data, method=method, headers=headers)
        try:
            with urllib.request.urlopen(request, timeout=60) as response:
                raw = response.read()
        except urllib.error.HTTPError as error:
            detail = error.read().decode(errors="replace")[:400]
            raise SeedError(f"{method} {path} -> {error.code} {detail}") from None
        except urllib.error.URLError as error:
            raise SeedError(f"{method} {path} -> {error.reason}") from None
        if method != "GET" and path != "/api/login":
            self.writes += 1
        return json.loads(raw) if raw[:1] in (b"{", b"[") else raw

    def login(self, username, password):
        return self.call("POST", "/api/login", body={"username": username, "password": password})["token"]


def multipart(fields, files):
    """Encode text fields (a list, so names may repeat) and files as multipart/form-data."""
    boundary = uuid.uuid4().hex
    body = bytearray()
    for name, value in fields:
        body += (f'--{boundary}\r\nContent-Disposition: form-data; name="{name}"\r\n'
                 f'Content-Type: text/plain; charset=UTF-8\r\n\r\n{value}\r\n').encode()
    for name, path in files:
        kind = mimetypes.guess_type(path.name)[0] or "application/octet-stream"
        body += (f'--{boundary}\r\nContent-Disposition: form-data; name="{name}"; filename="{path.name}"\r\n'
                 f"Content-Type: {kind}\r\n\r\n").encode()
        body += path.read_bytes() + b"\r\n"
    body += f"--{boundary}--\r\n".encode()
    return bytes(body), f"multipart/form-data; boundary={boundary}"


def load_images(assets, data):
    """Map image name -> processed file, refusing to start if any is missing or differs from the manifest."""
    manifest_path = assets / "manifest.json"
    if not manifest_path.is_file():
        raise SeedError(f"{manifest_path} not found; set SEED_ASSETS or --assets")
    processed = {Path(item["file"]).stem: item.get("processed") for item in json.loads(manifest_path.read_text())}
    wanted = [p["avatar"] for p in data["clients"] + data["freelancers"]]
    wanted += [p["poster"] for p in data["projects"]] + [p["image"] for p in data["portfolio"]]
    images = {}
    for name in wanted:
        entry = processed.get(name)
        if not entry:
            raise SeedError(f"{name}: not processed; run scripts/dev/prepare_seed_images.py")
        path = assets / entry["file"]
        if not path.is_file() or hashlib.sha256(path.read_bytes()).hexdigest() != entry["sha256"]:
            raise SeedError(f"{path}: missing or different from the manifest")
        images[name] = path
    return images


def deadline_of(spec):
    """The deadline to post a project with: the API only accepts a future one.

    Finished projects carry none of their own.
    """
    if not spec.get("deadline"):
        return (date.today() + timedelta(days=max(spec.get("took", 0), 30))).isoformat()
    return (date.fromisoformat(spec["deadline"]) + max(date.today() - DATA_DATE, timedelta(0))).isoformat()


def candidates(spec):
    """Everyone who applied to a project: the freelancer who gets it (or waits for it) and the others."""
    first = [{"freelancer": spec["freelancer"], "coverLetter": spec["coverLetter"]}] if spec.get("freelancer") else []
    return first + spec.get("applicants", [])


def people(data):
    return [(p, "CLIENT") for p in data["clients"]] + [(p, "FREELANCER") for p in data["freelancers"]]


class Seeder:
    def __init__(self, api, data, images, admin_token, password):
        self.api, self.data, self.images = api, data, images
        self.admin, self.password = admin_token, password
        self.tokens = {}

    def token(self, username):
        if username not in self.tokens:
            self.tokens[username] = self.api.login(username, self.password)
        return self.tokens[username]

    def run(self):
        self.accounts()
        self.client_profiles()
        self.freelancer_profiles()
        self.portfolios()
        for spec in self.data["projects"]:
            self.project(spec)
        if self.api.writes:
            # The admin has just handled every sign-up and submission, so those notices are not news.
            self.api.call("PUT", "/api/notifications/mark-all-read", self.admin)

    def accounts(self):
        existing = {u["username"]: u for u in self.api.call("GET", "/api/user/all", self.admin)}
        for person, role in people(self.data):
            name = person["username"]
            email = f"{name}@{self.data['emailDomain']}"
            found = existing.get(name)
            if found and (found["email"] != email or found["role"] != role):
                raise SeedError(f"{name} already exists with another email or role; not touching it")
            if not found:
                self.api.call("POST", "/api/register",
                              body={"username": name, "email": email, "password": self.password, "role": role})
                print(f"account   {name} ({role})")
            if not found or not found.get("verified", found.get("isVerified")):
                self.api.call("PUT", f"/api/user/{name}/verify", self.admin,
                              body={"verified": True, "reason": self.data["reasons"]["verify"]})

    def client_profiles(self):
        for person in self.data["clients"]:
            token = self.token(person["username"])
            current = self.api.call("GET", "/api/me/client-profile", token)
            if not current.get("displayName"):
                self.api.call("PUT", "/api/me/client-profile", token, body={"displayName": person["displayName"]})
                print(f"name      {person['username']}")
            if not current.get("avatarUrl"):
                self.api.call("POST", "/api/me/client-profile/avatar", token,
                              files=[("image", self.images[person["avatar"]])])
                print(f"avatar    {person['username']}")

    def freelancer_profiles(self):
        for person in self.data["freelancers"]:
            token = self.token(person["username"])
            current = self.current_profile(token)
            if not current or not current.get("title"):
                body = {k: person[k] for k in
                        ("displayName", "title", "city", "hourlyRate", "bio", "skills", "categories")}
                current = self.api.call("PUT", "/api/me/profile", token, body=body)
                print(f"profile   {person['username']}")
            if not current.get("avatarUrl"):
                self.api.call("POST", "/api/me/profile/avatar", token,
                              files=[("image", self.images[person["avatar"]])])
                print(f"avatar    {person['username']}")

    def current_profile(self, token):
        try:
            return self.api.call("GET", "/api/me/profile", token)
        except SeedError as error:
            if "PROFILE_REQUIRED" in str(error):
                return None
            raise

    def portfolios(self):
        for item in self.data["portfolio"]:
            token = self.token(item["freelancer"])
            if any(i["title"] == item["title"] for i in self.api.call("GET", "/api/me/portfolio", token)):
                continue
            fields = [("title", item["title"]), ("description", item["description"])]
            fields += [("tags", tag) for tag in item["tags"]]
            self.api.call("POST", "/api/me/portfolio", token, fields=fields,
                          files=[("image", self.images[item["image"]])])
            print(f"portfolio {item['freelancer']}")

    def find_project(self, spec):
        mine = self.api.call("GET", "/api/project/my-projects", self.token(spec["client"]))
        return next((p for p in mine if p["title"] == spec["title"]), None)

    def project(self, spec):
        client = self.token(spec["client"])
        found = self.find_project(spec)
        if not found:
            body = {k: spec[k] for k in ("title", "description", "budget")}
            body["deadline"] = deadline_of(spec)
            found = self.api.call("POST", "/api/project/post", client, body=body)
            print(f"project   {found['id']} {spec['title']}")
        pid, status = found["id"], found["projectStatus"]
        if status not in RANK:
            raise SeedError(f"project {pid} is {status}; fix it by hand before seeding again")
        target = spec["state"]

        if not found.get("imageUrl") and status != "COMPLETED":
            self.api.call("POST", f"/api/project/{pid}/image", client, files=[("image", self.images[spec["poster"]])])
        if status == "PENDING" and target != "PENDING":
            self.api.call("PUT", f"/api/project/{pid}/approve", self.admin,
                          body={"reason": self.data["reasons"]["approve"]})
            status = "APPROVED"
        if status == "APPROVED":
            self.apply(pid, spec)
        if RANK[target] >= RANK["IN_PROGRESS"] and status == "APPROVED":
            winner = self.application(self.token(spec["freelancer"]), pid)
            self.api.call("PUT", f"/api/application/{winner['id']}/approve", client)
            status = "IN_PROGRESS"
            print("  accepted")
        if status == "IN_PROGRESS":
            self.chat(pid, spec)
        if target == "COMPLETED":
            if status == "IN_PROGRESS":
                self.api.call("PUT", f"/api/project/{pid}/complete", client)
                print("  completed")
            self.reviews(pid, spec)

    def apply(self, pid, spec):
        for candidate in candidates(spec):
            token = self.token(candidate["freelancer"])
            if self.application(token, pid):
                continue
            self.api.call("POST", f"/api/projects/{pid}/applications", token,
                          body={"coverLetter": candidate["coverLetter"]})
            print(f"  applied   {candidate['freelancer']}")

    def application(self, token, pid):
        mine = self.api.call("GET", "/api/me/applications", token)
        return next((a for a in mine if a["project_id"] == pid), None)

    def chat(self, pid, spec):
        messages = spec.get("messages", [])
        if not messages:
            return
        base = f"/api/chat/{pid}"
        query = "?" + urllib.parse.urlencode({"freelancer": spec["freelancer"]})
        sent = {(m["sender"], m["content"])
                for m in self.api.call("GET", f"{base}/messages{query}", self.token(spec["client"]))}
        added = 0
        for message in messages:
            sender = spec[message["from"]]
            if (sender, message["text"]) in sent:
                continue
            token = self.token(sender)
            self.api.call("POST", f"{base}/read{query}", token)  # a reply implies the thread was read
            self.api.call("POST", f"{base}/send{query}", token, body={"content": message["text"]})
            added += 1
        if added:
            # In a finished project everything has been read; a running one keeps its latest message unread.
            if spec["state"] == "COMPLETED":
                other = "freelancer" if messages[-1]["from"] == "client" else "client"
                self.api.call("POST", f"{base}/read{query}", self.token(spec[other]))
            print(f"  messages  {added}")

    def reviews(self, pid, spec):
        existing = {r["authorUsername"]
                    for r in self.api.call("GET", f"/api/projects/{pid}/reviews", self.token(spec["client"]))}
        for review in spec.get("reviews", []):
            author = spec[review["from"]]
            if author in existing:
                continue
            self.api.call("POST", f"/api/projects/{pid}/reviews", self.token(author),
                          body={"rating": review["rating"], "comment": review["comment"]})
            print(f"  review    {author} {review['rating']}/5")

    # ---- read-only comparison ----

    def check(self):
        problems = []

        def expect(label, actual, wanted):
            if actual != wanted:
                problems.append(f"{label}: expected {wanted!r}, found {actual!r}")

        def image(label, url):
            if not url:
                problems.append(f"{label}: no image")
            elif len(self.api.call("GET", url)) < 1000:
                problems.append(f"{label}: image {url} is empty")

        users = {u["username"]: u for u in self.api.call("GET", "/api/user/all", self.admin)}
        for person, role in people(self.data):
            user = users.get(person["username"]) or {}
            expect(f"{person['username']} role", user.get("role"), role)
            expect(f"{person['username']} approved", user.get("verified", user.get("isVerified")), True)
        if problems:
            return problems  # without the accounts nothing else can be read
        for person in self.data["clients"]:
            profile = self.api.call("GET", "/api/me/client-profile", self.token(person["username"]))
            expect(f"{person['username']} name", profile.get("displayName"), person["displayName"])
            image(f"{person['username']} avatar", profile.get("avatarUrl"))
        for person in self.data["freelancers"]:
            name = person["username"]
            profile = self.api.call("GET", f"/api/public/freelancers/{name}")
            for key in ("displayName", "title", "city", "hourlyRate", "bio"):
                expect(f"{name} {key}", profile.get(key), person[key])
            for key in ("skills", "categories"):
                values = [v["slug"] if isinstance(v, dict) else v for v in profile.get(key, [])]
                expect(f"{name} {key}", sorted(values), sorted(person[key]))
            image(f"{name} avatar", profile.get("avatarUrl"))
        for person in self.data["freelancers"]:
            name = person["username"]
            mine = self.api.call("GET", "/api/me/portfolio", self.token(name))
            wanted = sorted(i["title"] for i in self.data["portfolio"] if i["freelancer"] == name)
            expect(f"{name} portfolio", sorted(i["title"] for i in mine), wanted)
            for item in mine:
                image(f"{name} portfolio '{item['title']}'", item.get("imageUrl"))
        messages_total = reviews_total = 0
        for spec in self.data["projects"]:
            label = spec["poster"].replace("poster", "project")
            found = self.find_project(spec)
            if not found:
                problems.append(f"{label}: missing")
                continue
            pid = found["id"]
            detail = self.api.call("GET", f"/api/project/id/{pid}", self.token(spec["client"]))
            expect(f"{label} state", detail["projectStatus"], spec["state"])
            target = spec["state"]
            for key in ("description", "budget"):
                expect(f"{label} {key}", detail[key], spec[key])
            if target != "COMPLETED":  # finished projects are dated afterwards, see backdate_demo.py
                # Not an exact match: the date moves with the day the stack was seeded.
                if detail["deadline"] < spec["deadline"]:
                    problems.append(f"{label} deadline: {detail['deadline']} is before {spec['deadline']}")
            image(f"{label} poster", detail.get("imageUrl"))
            taken = RANK[target] >= RANK["IN_PROGRESS"]
            for number, candidate in enumerate(candidates(spec)):
                application = self.application(self.token(candidate["freelancer"]), pid) or {}
                wanted = "WAITING" if not taken else ("APPROVED" if number == 0 else "REJECTED")
                expect(f"{label} application of {candidate['freelancer']}",
                       application.get("applicationStatus"), None if target == "PENDING" else wanted)
            expect(f"{label} freelancer", detail.get("freelancerUsername"), spec["freelancer"] if taken else None)
            if spec.get("messages"):
                query = "?" + urllib.parse.urlencode({"freelancer": spec["freelancer"]})
                chat = self.api.call("GET", f"/api/chat/{pid}/messages{query}", self.token(spec["client"]))
                wanted = {(spec[m["from"]], m["text"]) for m in spec["messages"]}
                present = {(m["sender"], m["content"]) for m in chat}
                expect(f"{label} messages missing", sorted(wanted - present), [])
                messages_total += len(wanted & present)
            reviews = self.api.call("GET", f"/api/projects/{pid}/reviews", self.token(spec["client"]))
            wanted = sorted((spec[r["from"]], r["rating"], r["comment"]) for r in spec.get("reviews", []))
            expect(f"{label} reviews", sorted((r["authorUsername"], r["rating"], r["comment"]) for r in reviews), wanted)
            reviews_total += len(reviews)
        print(f"checked {len(people(self.data))} accounts, {len(self.data['projects'])} projects, "
              f"{messages_total} messages, {reviews_total} reviews")
        return problems


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("base_url", help="frontend or backend of a local stack, e.g. http://localhost:3020")
    parser.add_argument("--check", action="store_true", help="compare the stack with the data file, write nothing")
    parser.add_argument("--data", type=Path, default=Path(__file__).with_suffix(".json"))
    parser.add_argument("--assets", type=Path, default=Path(os.environ.get("SEED_ASSETS") or REPO / "seed-assets"))
    args = parser.parse_args()

    if urllib.parse.urlsplit(args.base_url).hostname not in LOCAL_HOSTS:
        sys.exit("refusing to seed anything but a local stack")
    user, password, demo = (os.environ.get(k) for k in ("ADMIN_USER", "ADMIN_PASS", "DEMO_PASS"))
    if not (user and password and demo):
        sys.exit("set ADMIN_USER, ADMIN_PASS and DEMO_PASS")
    if len(demo) < 8:
        sys.exit("DEMO_PASS must have at least 8 characters")

    try:
        data = merge(json.loads(args.data.read_text()))
        images = load_images(args.assets, data)
        api = Api(args.base_url)
        seeder = Seeder(api, data, images, api.login(user, password), demo)
        if args.check:
            problems = seeder.check()
            for problem in problems:
                print("DIFF", problem)
            sys.exit(f"{len(problems)} difference(s)" if problems else 0)
        seeder.run()
        print(f"done: {api.writes} write request(s)")
    except SeedError as error:
        sys.exit(f"error: {error}")


if __name__ == "__main__":
    main()
