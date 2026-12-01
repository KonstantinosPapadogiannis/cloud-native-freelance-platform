#!/usr/bin/env python3
"""Spread the demo marketplace over the past months.

The API can only create things "now". This moves the timestamps of what seed_marketplace.py created back,
using the `age`, `took` and `late` of every project in the seed data.

    python3 scripts/dev/backdate_demo.py --container ergohub-seed-postgres-1 [--dry-run]

It edits the database directly, so take a backup first. Only rows that belong to the demo accounts
(@ergodemo.example) are touched, in one transaction. Times are derived from the data and fixed random seeds,
relative to the moment it runs, so it can be repeated.
"""
import argparse
import json
import random
import subprocess
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

from seed_history import merge

DOMAIN = "@ergodemo.example"
# The portfolio item that should be the newest one, which makes it the cover of the freelancer's card.
COVERS = {
    "ioanna_dimitriou": "portfolio-05-vine", "michalis_sotiropoulos": "work-fleet",
    "thanasis_kyriakidis": "work-guesthouse", "stelios_manolakis": "work-loyalty",
    "anna_petropoulou": "work-shifts", "giorgos_antoniou": "work-routes",
    "natalia_vergou": "work-training", "evangelos_nastos": "work-migration",
    "sofia_milioti": "work-booking", "myrto_savvidou": "work-coffee",
}
# Accounts that are neither admins nor demo accounts. More than this means the database is not a demo copy.
MAX_OTHER_ACCOUNTS = 3

SNAPSHOT = """
select json_build_object(
  'users', (select json_agg(t) from (select id, username, email, role from users) t),
  'projects', (select json_agg(t) from (select id, client_id, title, project_status from projects) t),
  'applications', (select json_agg(t) from (select id, project_id, freelancer_id, application_status
                                            from applications order by id) t),
  'messages', (select json_agg(t) from (select id, project_id, sender_id, freelancer_id, content,
                                        read_at is not null as read from chat_messages order by id) t),
  'reviews', (select json_agg(t) from (select id, project_id, author_id from reviews order by id) t),
  'portfolio', (select json_agg(t) from (select i.id, f.user_id, i.title from portfolio_items i
                                         join freelancer_profiles f on f.id = i.profile_id) t),
  'notifications', (select json_agg(t) from (select id, user_id, type, params from notifications order by id) t),
  'mails', (select json_agg(t) from (select id, recipient from mails order by id) t)
);
"""

MINUTE, HOUR, DAY = timedelta(minutes=1), timedelta(hours=1), timedelta(days=1)


def psql(container, sql):
    command = ["docker", "exec", "-i", container, "sh", "-c",
               'psql -X -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d freelancer_db -At']
    result = subprocess.run(command, input=sql, text=True, capture_output=True)
    if result.returncode:
        raise SystemExit(f"psql failed: {result.stderr.strip()}")
    return result.stdout


def between(rng, start, end, skew=1.0):
    """A moment between two others; a skew above 1 favours the start."""
    if end <= start:
        return start
    return start + (end - start) * rng.random() ** skew


def in_daytime(rng, moment):
    """Same date, at an hour people work (06:00-19:00 UTC, 08:00-21:00 in Greece)."""
    return moment.replace(hour=rng.randint(6, 18), minute=rng.randint(0, 59), second=rng.randint(0, 59))


def awake(moment, floor, ceiling):
    """Push a night-time moment to the next morning, staying inside the allowed window."""
    if moment.hour < 6 or moment.hour >= 20:
        day = moment if moment.hour < 6 else moment + DAY
        shifted = day.replace(hour=6 + moment.minute % 4)
        if floor <= shifted <= ceiling:
            return shifted
    return moment


class Timeline:
    def __init__(self, data, db, now):
        self.data, self.db, self.now = data, db, now
        self.users = {u["id"]: u for u in db["users"] if u["email"].endswith(DOMAIN)}
        self.by_name = {u["username"]: u["id"] for u in self.users.values()}
        self.created, self.approved_account, self.first_activity = {}, {}, {}
        self.projects = {}          # id -> dict(posted, approved, accepted, completed, deadline, status)
        self.applications, self.messages, self.reviews, self.portfolio, self.profiles = {}, {}, {}, {}, {}
        self.unread = set()

    def activity(self, user_id, moment):
        if user_id not in self.first_activity or moment < self.first_activity[user_id]:
            self.first_activity[user_id] = moment

    def plan_projects(self):
        rows = {(p["client_id"], p["title"]): p for p in self.db["projects"]}
        for spec in self.data["projects"]:
            row = rows.get((self.by_name.get(spec["client"]), spec["title"]))
            if not row:
                raise SystemExit(f"{spec['title']}: not in the database, run the seed first")
            if row["project_status"] != spec["state"]:
                raise SystemExit(f"{spec['title']}: state is {row['project_status']}, expected {spec['state']}")
            rng = random.Random(f"project:{spec['poster']}")
            now, age, state = self.now, spec["age"], spec["state"]
            if age:
                posted = in_daytime(rng, now - age * DAY)
            else:
                posted = now - rng.uniform(3, 9) * HOUR
            posted = min(posted, now - 2 * HOUR)
            plan = {"id": row["id"], "state": state, "posted": posted, "approved": None, "accepted": None,
                    "completed": None, "deadline": None}
            if state != "PENDING":
                plan["approved"] = min(awake(posted + rng.uniform(0.7, 8) * HOUR, posted, now), now - HOUR)
            if state in ("IN_PROGRESS", "COMPLETED"):
                span = spec["took"] if state == "COMPLETED" else age
                delay = max(min(rng.uniform(2, 5), span * 0.3), 0.6)
                plan["accepted"] = min(awake(posted + delay * DAY, plan["approved"] + HOUR, now), now - 4 * HOUR)
            if state == "COMPLETED":
                end = in_daytime(rng, posted + spec["took"] * DAY)
                plan["completed"] = min(max(end, plan["accepted"] + DAY), now - 30 * HOUR)
                late = spec.get("late") or 0
                margin = -late if late else rng.randint(1, 9)
                plan["deadline"] = (plan["completed"] + margin * DAY).date()
            self.projects[row["id"]] = plan
            self.activity(row["client_id"], posted)
            self.plan_applications(row["id"], plan, rng)
            self.plan_messages(row["id"], plan, rng)
            self.plan_reviews(row["id"], plan, rng)

    def plan_applications(self, project_id, plan, rng):
        rows = [a for a in self.db["applications"] if a["project_id"] == project_id]
        if not rows:
            return
        start = plan["approved"] + 30 * MINUTE
        end = plan["accepted"] - 30 * MINUTE if plan["accepted"] else self.now - 20 * MINUTE
        start = min(start, end)
        skew = 1.0 if plan["accepted"] else 1.5
        moments = sorted(awake(between(rng, start, end, skew), start, end) for _ in rows)
        for row, moment in zip(rows, moments):
            self.applications[row["id"]] = (moment, project_id, row["freelancer_id"], row["application_status"])
            self.activity(row["freelancer_id"], moment)

    def plan_messages(self, project_id, plan, rng):
        rows = [m for m in self.db["messages"] if m["project_id"] == project_id]
        if not rows:
            return
        applied = [t for t, pid, _, _ in self.applications.values() if pid == project_id]
        start = (plan["accepted"] or min(applied, default=plan["approved"])) + HOUR
        if plan["completed"]:
            end = plan["completed"] - HOUR
        elif plan["state"] == "IN_PROGRESS":
            end = self.now - rng.uniform(2, 28) * HOUR  # work in progress has a recent conversation
        else:
            end = self.now - HOUR
        end = max(end, start + len(rows) * 10 * MINUTE)
        end = min(end, self.now - 5 * MINUTE)
        start = min(start, end - len(rows) * 5 * MINUTE)
        moments = [end]
        # Walk backwards from the last message: mostly quick replies, sometimes a gap of days.
        for left in range(len(rows) - 1, 0, -1):
            current = moments[0]
            if rng.random() < 0.6:
                earlier = current - rng.uniform(8, 170) * MINUTE
            else:
                earlier = current - (current - start) * rng.uniform(0.25, 0.7)
            floor = start + (left - 1) * 3 * MINUTE
            moments.insert(0, max(min(earlier, current - 3 * MINUTE), floor))
        for row, moment in zip(rows, moments):
            old = self.now - moment > 36 * HOUR
            read_at = min(moment + rng.uniform(2, 240) * MINUTE, self.now) if row["read"] or old else None
            self.messages[row["id"]] = (moment, read_at, row)

    def plan_reviews(self, project_id, plan, rng):
        rows = [r for r in self.db["reviews"] if r["project_id"] == project_id]
        if not rows:
            return
        client = next((p["client_id"] for p in self.db["projects"] if p["id"] == project_id), None)
        moment = plan["completed"]
        for row in sorted(rows, key=lambda r: r["author_id"] != client):  # the client reviews first
            moment = min(awake(moment + rng.uniform(1, 28) * HOUR, moment, self.now), self.now - 10 * MINUTE)
            self.reviews[row["id"]] = (moment, project_id, row["author_id"])

    def plan_accounts(self):
        for user_id, user in self.users.items():
            rng = random.Random(f"user:{user['username']}")
            first = self.first_activity.get(user_id, self.now - 30 * DAY)
            created = in_daytime(rng, first - rng.uniform(3, 24) * DAY)
            self.created[user_id] = created
            approval = awake(created + rng.uniform(1, 20) * HOUR, created, first - HOUR)
            self.approved_account[user_id] = min(approval, first - HOUR)

    def plan_portfolios(self):
        rows = {(p["user_id"], p["title"]): p["id"] for p in self.db["portfolio"]}
        for username, cover in COVERS.items():
            user_id = self.by_name[username]
            rng = random.Random(f"portfolio:{username}")
            items = [i for i in self.data["portfolio"] if i["freelancer"] == username]
            items.sort(key=lambda i: i["image"] == cover)
            start = self.approved_account[user_id] + 2 * HOUR
            end = self.now - rng.uniform(4, 30) * DAY
            end = max(end, start + len(items) * HOUR)
            span = (end - start) / len(items)
            moment = start
            for index, item in enumerate(items):
                moment = min(awake(between(rng, start + span * index, start + span * (index + 1)), start, end), end)
                self.portfolio[rows[(user_id, item["title"])]] = moment
            self.profiles[user_id] = min(moment + rng.uniform(0.5, 4) * DAY, self.now - HOUR)

    def notification_time(self, row, seen):
        params = row["params"]
        params = json.loads(params) if isinstance(params, str) else (params or {})
        kind = row["type"]
        subject = self.by_name.get(params.get("username"))
        project = self.projects.get(int(params["projectId"])) if params.get("projectId") else None
        if kind == "USER_REGISTERED":
            return self.created.get(subject)
        if kind == "ACCOUNT_APPROVED":
            return self.approved_account.get(row["user_id"])
        if project is None:
            return None
        pid = project["id"]
        if kind == "PROJECT_SUBMITTED":
            return project["posted"]
        if kind == "PROJECT_APPROVED":
            return project["approved"]
        if kind in ("APPLICATION_ACCEPTED", "APPLICATION_REJECTED"):
            return project["accepted"]
        if kind == "PROJECT_COMPLETED":
            return project["completed"]
        if kind == "APPLICATION_RECEIVED":
            return next((t for t, p, f, _ in self.applications.values() if p == pid and f == subject), None)
        if kind == "REVIEW_RECEIVED":
            return next((t for t, p, a in self.reviews.values() if p == pid and a == subject), None)
        if kind == "NEW_MESSAGE":
            freelancer = self.by_name.get(params.get("freelancer"))
            moments = [t for t, _, m in self.messages.values()
                       if m["project_id"] == pid and m["sender_id"] == subject
                       and (freelancer is None or m["freelancer_id"] == freelancer)]
            if not moments:
                return None
            key = (row["user_id"], pid, subject)
            seen[key] = seen.get(key, -1) + 1
            return sorted(moments)[min(seen[key], len(moments) - 1)]
        return None

    def statements(self):
        def stamp(value):
            """For columns with a time zone."""
            return f"'{value.isoformat()}'" if value else "null"

        def naive(value):
            """For columns without one; the backend writes UTC into them."""
            return f"'{value.replace(tzinfo=None).isoformat()}'" if value else "null"

        moments, sql = [], []

        def update(table, row_id, **values):
            sets = ", ".join(f"{column} = {text}" for column, text in values.items())
            sql.append(f'update {table} set {sets} where id = {int(row_id)};')

        for user_id, created in self.created.items():
            moments.append(created)
            update("users", user_id, created_at=stamp(created))
        for project_id, plan in self.projects.items():
            changed = plan["completed"] or plan["accepted"] or plan["approved"] or plan["posted"]
            values = {"created_at": naive(plan["posted"]), "status_changed_at": stamp(changed)}
            if plan["deadline"]:
                values["deadline"] = f"'{plan['deadline'].isoformat()}'"
            moments += [plan["posted"], changed]
            update("projects", project_id, **values)
        for row_id, (moment, *_) in self.applications.items():
            moments.append(moment)
            update("applications", row_id, created_at=naive(moment))
        for row_id, (moment, read_at, _) in self.messages.items():
            moments.append(moment)
            update("chat_messages", row_id, timestamp=naive(moment), read_at=naive(read_at))
        for row_id, (moment, *_) in self.reviews.items():
            moments.append(moment)
            update("reviews", row_id, created_at=stamp(moment))
        for row_id, moment in self.portfolio.items():
            moments.append(moment)
            update("portfolio_items", row_id, created_at=stamp(moment))
        for user_id, moment in self.profiles.items():
            moments.append(moment)
            sql.append(f"update freelancer_profiles set updated_at = {stamp(moment)} where user_id = {int(user_id)};")
        seen = {}
        for row in self.db["notifications"] or []:
            moment = self.notification_time(row, seen)
            if not moment:
                continue  # about an account or a project outside the demo
            moments.append(moment)
            values = {"timestamp": naive(moment)}
            if self.now - moment > 3 * DAY:
                values["read"] = "true"
            update("notifications", row["id"], **values)
        for row in self.db["mails"] or []:
            user_id = self.by_name.get(row["recipient"].removesuffix(DOMAIN))
            if user_id and row["recipient"].endswith(DOMAIN):
                update("mails", row["id"], sent_at=naive(self.approved_account[user_id] + MINUTE))
        late = [m for m in moments if m > self.now]
        if late:
            raise SystemExit(f"{len(late)} timestamp(s) would be in the future, latest {max(late)}")
        return sql


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--container", required=True, help="PostgreSQL container of the demo stack")
    parser.add_argument("--data", type=Path, default=Path(__file__).with_name("seed_marketplace.json"))
    parser.add_argument("--dry-run", action="store_true", help="run every update, then roll back")
    args = parser.parse_args()

    db = json.loads(psql(args.container, SNAPSHOT))
    others = [u for u in db["users"] if u["role"] != "ADMIN" and not u["email"].endswith(DOMAIN)]
    if len(others) > MAX_OTHER_ACCOUNTS:
        sys.exit(f"refusing: {len(others)} accounts outside the demo, this does not look like a demo database")

    data = merge(json.loads(args.data.read_text()))
    now = datetime.now(timezone.utc).replace(microsecond=0)
    timeline = Timeline(data, db, now)
    timeline.plan_projects()
    timeline.plan_accounts()
    timeline.plan_portfolios()
    sql = timeline.statements()

    end = "rollback;" if args.dry_run else "commit;"
    psql(args.container, "\n".join(["begin;", *sql, end]))
    oldest = min(timeline.created.values())
    print(f"{'checked' if args.dry_run else 'applied'} {len(sql)} updates; "
          f"accounts from {oldest:%Y-%m-%d}, {len(others)} account(s) outside the demo left untouched")


if __name__ == "__main__":
    main()
