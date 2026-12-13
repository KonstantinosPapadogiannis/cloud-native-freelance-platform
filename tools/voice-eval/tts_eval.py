#!/usr/bin/env python3
"""Blind TTS evaluation rounds for the ErgoHub voice feature (stdlib only).

Reads ELEVENLABS_API_KEY and ELEVENLABS_VOICE_ID from ~/.config/ergohub-voice/env.
Neither value is ever printed, logged or written to a file: every message that
could echo a request detail goes through redact() first.

Subcommands:
  preflight  free: reads the balance and the ledger, applies the stop rules of
             section 5a of the plan and prints the cost table
  run        billable: preflight, then one request per script line per set
  reconcile  free: balance and /v1/usage/character-stats since a given time
"""
from __future__ import annotations

import argparse
import csv
import datetime as dt
import http.client
import json
import secrets
import statistics
import string
import sys
import time
import urllib.parse
from pathlib import Path

API_HOST = "api.elevenlabs.io"
ENV_FILE = Path.home() / ".config/ergohub-voice/env"
OUT_DIR = Path.home() / "Documents/ergohub-voice-eval"
LEDGER = OUT_DIR / "credits-ledger.csv"
USER_AGENT = "ergohub-voice-eval/1"

# Stop rules, plan section 5a.
MIN_RESERVE = 10_000
DEMO_RESERVE = 15_000
S_HARD = 15_000
S_WARN = 12_000
SMALLER_CAPS_BELOW = 24_900
# Ceilings of the phases after P1: P2 100, P4 1000, P5 2000, P6 300, P7 4000.
REMAINING_PHASE_CAPS = 7_400

LEDGER_FIELDS = ["date", "phase", "model", "settings", "chars", "multiplier", "est_credits",
                 "balance_before", "balance_after", "actual_delta", "cumulative_s"]


class Abort(Exception):
    pass


def load_env() -> dict[str, str]:
    values: dict[str, str] = {}
    for raw in ENV_FILE.read_text().splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        if line.startswith("export "):
            line = line[len("export "):]
        key, value = line.split("=", 1)
        values[key.strip()] = value.strip().strip("'\"")
    for name in ("ELEVENLABS_API_KEY", "ELEVENLABS_VOICE_ID"):
        if not values.get(name):
            raise Abort(f"{name} missing in the env file")
    return values


class Api:
    def __init__(self, env: dict[str, str]):
        self._key = env["ELEVENLABS_API_KEY"]
        self._voice = env["ELEVENLABS_VOICE_ID"]

    def redact(self, text: str) -> str:
        return text.replace(self._key, "<key>").replace(self._voice, "<voice>")

    def _connect(self) -> http.client.HTTPSConnection:
        return http.client.HTTPSConnection(API_HOST, timeout=30)

    def _headers(self, extra: dict[str, str] | None = None) -> dict[str, str]:
        headers = {"xi-api-key": self._key, "User-Agent": USER_AGENT}
        if extra:
            headers.update(extra)
        return headers

    def _fail(self, what: str, status: int, body: bytes) -> Abort:
        detail = ""
        try:
            parsed = json.loads(body.decode("utf-8", "replace"))
            d = parsed.get("detail", parsed)
            if isinstance(d, dict):
                detail = f"{d.get('status', '')}: {d.get('message', '')}"
            else:
                detail = str(d)
        except (ValueError, AttributeError):
            detail = body[:200].decode("utf-8", "replace")
        return Abort(self.redact(f"{what} -> HTTP {status} {detail}")[:400])

    def get_json(self, path: str, query: dict | None = None) -> dict:
        url = path + ("?" + urllib.parse.urlencode(query) if query else "")
        conn = self._connect()
        try:
            conn.request("GET", url, headers=self._headers())
            resp = conn.getresponse()
            body = resp.read()
        finally:
            conn.close()
        if resp.status != 200:
            raise self._fail(f"GET {path}", resp.status, body)
        return json.loads(body)

    def tts(self, payload: dict, output_format: str) -> dict:
        """One streaming TTS request on a fresh TLS connection, as in round A."""
        path = (f"/v1/text-to-speech/{urllib.parse.quote(self._voice)}/stream?"
                + urllib.parse.urlencode({"output_format": output_format}))
        conn = self._connect()
        try:
            t0 = time.perf_counter()
            conn.request("POST", path, body=json.dumps(payload).encode("utf-8"),
                         headers=self._headers({"Content-Type": "application/json",
                                                "Accept": "audio/mpeg"}))
            resp = conn.getresponse()
            t_headers = time.perf_counter()
            if resp.status != 200:
                raise self._fail("POST tts", resp.status, resp.read())
            first = resp.read(1)
            t_first = time.perf_counter()
            rest = resp.read()
            t_end = time.perf_counter()
        finally:
            conn.close()
        return {
            "audio": first + rest,
            "headers_ms": round((t_headers - t0) * 1000),
            "ttfb_ms": round((t_first - t0) * 1000),
            "total_ms": round((t_end - t0) * 1000),
            "request_id": resp.getheader("request-id") or "",
            "x_character_count": resp.getheader("x-character-count") or "",
        }


def balance(api: Api) -> int:
    sub = api.get_json("/v1/user/subscription")
    return int(sub["character_limit"]) - int(sub["character_count"])


def ledger_s() -> float:
    s = 0.0
    with LEDGER.open(newline="") as fh:
        for row in csv.DictReader(fh):
            if row.get("cumulative_s"):
                s = float(row["cumulative_s"])
    return s


def ledger_append(row: dict) -> None:
    with LEDGER.open("a", newline="") as fh:
        csv.DictWriter(fh, fieldnames=LEDGER_FIELDS).writerow(row)


def model_multiplier(api: Api, model_id: str) -> float | None:
    models = api.get_json("/v1/models")
    for m in models if isinstance(models, list) else []:
        if m.get("model_id") == model_id:
            rates = m.get("model_rates") or {}
            value = rates.get("character_cost_multiplier")
            return float(value) if value is not None else None
    raise Abort(f"model {model_id} not listed by /v1/models")


def preflight(api: Api, cap: int, est: float, chars: int) -> tuple[int, float]:
    b0 = balance(api)
    s = ledger_s()
    after_e, after_c = b0 - est, b0 - cap
    demo = b0 - cap - REMAINING_PHASE_CAPS
    print(f"chars {chars} | E {est:.0f} / C {cap} | B0 {b0} | after {after_e:.0f} "
          f"(worst {after_c}) | demo worst {demo} | S {s:.0f} -> up to {s + cap:.0f}")
    problems = []
    if b0 - cap < MIN_RESERVE:
        problems.append("B0 - C < 10000: new GO needed")
    if s + cap > S_HARD:
        problems.append("S + C > 15000")
    if demo < DEMO_RESERVE:
        problems.append("B0 - C - remaining caps < 15000")
    if s + cap > S_WARN:
        problems.append("S + C > 12000: owner must confirm")
    if b0 < SMALLER_CAPS_BELOW:
        problems.append("B0 < 24900: propose smaller caps first")
    if problems:
        raise Abort("stop rules: " + "; ".join(problems))
    print("stop rules: all pass")
    return b0, s


def pick_codes(n: int) -> list[str]:
    used = set()
    for mapping in OUT_DIR.glob("round-*-mapping-*.csv"):
        with mapping.open(newline="") as fh:
            used |= {row["code"] for row in csv.DictReader(fh)}
    pool = [c for c in string.ascii_uppercase if c not in used and c not in "IOQ"]
    return secrets.SystemRandom().sample(pool, n)


def p95(values: list[int]) -> float:
    return statistics.quantiles(values, n=20, method="inclusive")[18]


def cmd_run(args, api: Api) -> None:
    lines = [l.strip() for l in Path(args.script).read_text().splitlines() if l.strip()]
    stabilities = [float(x) for x in args.stabilities.split(",")]
    chars_per_set = sum(len(l) for l in lines)
    total_chars = chars_per_set * len(stabilities)
    est_total = total_chars * args.multiplier

    listed = model_multiplier(api, args.model)
    if listed is not None and listed > args.multiplier:
        raise Abort(f"listed multiplier {listed} > assumed {args.multiplier}")
    if listed is not None and listed > 1:
        raise Abort("multiplier above 1 fails the gate")
    b0, s = preflight(api, args.cap, est_total, total_chars)
    if args.dry_run:
        print("dry run: no billable request sent")
        return

    round_tag = args.round
    codes = pick_codes(len(stabilities))
    sets = [{"label": f"B{i + 1}", "stability": st, "code": codes[i]}
            for i, st in enumerate(stabilities)]
    run_order = secrets.SystemRandom().sample(sets, len(sets))

    mapping_path = OUT_DIR / f"round-{round_tag}-mapping-OPEN-AFTER-SCORING.csv"
    meas_path = OUT_DIR / f"round-{round_tag}-measurements.csv"
    for path in (mapping_path, meas_path):
        if path.exists():
            raise Abort(f"{path.name} exists; pick another --round")

    with mapping_path.open("w", newline="") as fh:
        w = csv.writer(fh)
        w.writerow(["code", "set", "model_id", "mult", "norm", "vs_stability", "vs_similarity_boost",
                    "vs_style", "vs_speed", "vs_use_speaker_boost", "language_code", "stitching"])
        for st in sets:
            w.writerow([st["code"], st["label"], args.model, args.multiplier, args.norm, st["stability"],
                        0.75, 0.0, 1.0, True, "el", "previous_request_ids<=3"])

    spent_est = 0.0
    with meas_path.open("w", newline="") as fh:
        meas = csv.writer(fh)
        meas.writerow(["code", "sentence", "chars", "headers_ms", "ttfb_ms", "total_ms", "bytes",
                       "request_id", "x_character_count", "prev_ids"])
        for st in run_order:
            before = balance(api)
            ids: list[str] = []
            ttfbs: list[int] = []
            chunks: list[bytes] = []
            set_chars = 0
            try:
                for n, text in enumerate(lines, start=1):
                    cost = len(text) * args.multiplier
                    if spent_est + cost > args.cap:
                        raise Abort(f"cap {args.cap} would be exceeded; stopped before {st['code']}-{n:02d}")
                    payload = {
                        "text": text,
                        "model_id": args.model,
                        "language_code": "el",
                        "apply_text_normalization": args.norm,
                        "voice_settings": {"stability": st["stability"], "similarity_boost": 0.75,
                                           "style": 0.0, "speed": 1.0, "use_speaker_boost": True},
                    }
                    prev = [i for i in ids if i][-3:]
                    if prev:
                        payload["previous_request_ids"] = prev
                    r = api.tts(payload, args.output_format)
                    spent_est += cost
                    set_chars += len(text)
                    (OUT_DIR / f"{st['code']}-{n:02d}.mp3").write_bytes(r["audio"])
                    chunks.append(r["audio"])
                    ids.append(r["request_id"])
                    ttfbs.append(r["ttfb_ms"])
                    meas.writerow([f"{st['code']}-{n:02d}", n, len(text), r["headers_ms"], r["ttfb_ms"],
                                   r["total_ms"], len(r["audio"]), r["request_id"], r["x_character_count"],
                                   len(prev)])
                    fh.flush()
            finally:
                if set_chars:
                    (OUT_DIR / f"{st['code']}-all.mp3").write_bytes(b"".join(chunks))
                    after = balance(api)
                    s += set_chars * args.multiplier
                    ledger_append({
                        "date": dt.datetime.now().isoformat(timespec="seconds"),
                        "phase": f"P1g-round{round_tag.upper()}",
                        "model": args.model,
                        "settings": f"norm={args.norm} code={st['code']} stitch",
                        "chars": set_chars, "multiplier": args.multiplier,
                        "est_credits": set_chars * args.multiplier,
                        "balance_before": before, "balance_after": after,
                        "actual_delta": before - after, "cumulative_s": s,
                    })
            missing = sum(1 for i in ids if not i)
            print(f"set {st['code']}: n={len(ttfbs)} ttfb p50 {statistics.median(ttfbs):.0f} "
                  f"p95 {p95(ttfbs):.0f} ms, first {ttfbs[0]} ms, missing request ids {missing}")

    scores = OUT_DIR / f"round-{round_tag}-scores.csv"
    if not scores.exists():
        with scores.open("w", newline="") as fh:
            w = csv.writer(fh)
            w.writerow(["code", "Προφορά (25)", "Τονισμός (15)", "Φυσικότητα (15)",
                        "Αριθμοί, ημερομηνίες, ποσά (15)", "Ονόματα (10)", "Αγγλικοί όροι (10)",
                        "Ήρεμος τόνος (10)", "Έργο Χαμπ σωστό (ναι/όχι)", "Ώρα σωστή (ναι/όχι)", "Σχόλιο"])
            for code in sorted(c["code"] for c in sets):
                w.writerow([code] + [""] * 10)
    print(f"estimated spend {spent_est:.1f}; files in {OUT_DIR}")


def cmd_reconcile(args, api: Api) -> None:
    print(f"balance now {balance(api)}")
    now_ms = int(time.time() * 1000)
    data = api.get_json("/v1/usage/character-stats", {
        "start_unix": args.since_ms, "end_unix": now_ms, "breakdown_type": "model",
        "aggregation_interval": "cumulative"})
    usage = data.get("usage", {})
    for key, values in usage.items():
        print(f"{key}: {sum(v for v in values if v):.0f}")


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    run = sub.add_parser("run")
    run.add_argument("--script", required=True)
    run.add_argument("--round", required=True, help="tag used in output file names, e.g. b")
    run.add_argument("--model", default="eleven_v4_turbo")
    run.add_argument("--multiplier", type=float, default=0.5)
    run.add_argument("--norm", default="auto", choices=["auto", "on", "off"])
    run.add_argument("--stabilities", default="0.5,0.35,0.25")
    run.add_argument("--cap", type=int, required=True)
    run.add_argument("--output-format", default="mp3_44100_128")
    run.add_argument("--dry-run", action="store_true", help="free checks only")
    rec = sub.add_parser("reconcile")
    rec.add_argument("--since-ms", type=int, required=True)
    args = ap.parse_args()
    api = None
    try:
        api = Api(load_env())
        if args.cmd == "run":
            cmd_run(args, api)
        else:
            cmd_reconcile(args, api)
    except Abort as exc:
        print(f"ABORT: {exc}", file=sys.stderr)
        return 2
    except Exception as exc:  # never let a traceback echo request details
        text = f"{type(exc).__name__}: {exc}"
        print("ERROR: " + (api.redact(text) if api else text)[:400], file=sys.stderr)
        return 3
    return 0


if __name__ == "__main__":
    sys.exit(main())
