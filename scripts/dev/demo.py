#!/usr/bin/env python3
"""Start ErgoHub locally and fill it with the demo marketplace, in one command.

    python3 scripts/dev/demo.py

Downloads the demo images, starts the Docker Compose stack, creates the administrator, seeds through the
public API, moves the dates into the past months and compares the result with the seed data. Safe to run
again. Needs Docker with the Compose plugin and Python 3.10 or newer. Local demo stacks only.

ADMIN_USER, ADMIN_PASS and DEMO_PASS override the generated sign-ins, kept in docker/demo.env.
"""
import argparse
import hashlib
import io
import json
import os
import re
import secrets
import subprocess
import sys
import time
import urllib.error
import urllib.request
import zipfile
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
SCRIPTS = REPO / "scripts" / "dev"
STACK_ENV = REPO / "docker" / ".env"
SIGN_INS = REPO / "docker" / "demo.env"

ASSETS_URL = ("https://github.com/KonstantinosPapadogiannis/cloud-native-freelance-platform/"
              "releases/download/demo-assets-v1/ergohub-demo-assets-v1.zip")
ASSETS_SHA256 = "2ff3d094a08d586d23230a5fa7e90708def34abaaa9994a4dde8d8a190ace431"
ASSET_NAME = re.compile(r"manifest\.json|NOTICE\.txt|processed/[a-z0-9-]+\.jpg")


def step(text):
    print(f"\n== {text}", flush=True)


def compose(*args, **kwargs):
    # COMPOSE_FILE, when set, replaces the default file, as it does for docker compose itself.
    files = [] if os.environ.get("COMPOSE_FILE") else ["-f", "docker/docker-compose.yml"]
    kwargs.setdefault("check", True)
    return subprocess.run(["docker", "compose", *files, *args], cwd=REPO, **kwargs)


def fetch_assets(assets, archive):
    if (assets / "manifest.json").is_file():
        print(f"using the images in {assets}")
        return
    if archive:
        data = archive.read_bytes()
    else:
        print(f"downloading {ASSETS_URL}")
        try:
            with urllib.request.urlopen(ASSETS_URL, timeout=120) as response:
                data = response.read()
        except urllib.error.URLError as error:
            sys.exit(f"download failed ({error}); fetch the file in a browser and pass --assets-zip <file>")
    if hashlib.sha256(data).hexdigest() != ASSETS_SHA256:
        sys.exit("the image archive does not match its checksum; nothing was extracted")
    with zipfile.ZipFile(io.BytesIO(data)) as files:
        for name in files.namelist():
            if not ASSET_NAME.fullmatch(name):
                sys.exit(f"unexpected file in the archive: {name}")
        files.extractall(assets)
    print(f"images extracted to {assets}")


def read_env(path):
    lines = path.read_text().splitlines() if path.is_file() else []
    return dict(line.split("=", 1) for line in lines if "=" in line and not line.startswith("#"))


def ensure_secret():
    if read_env(STACK_ENV).get("JWT_SECRET"):
        return
    with STACK_ENV.open("a") as env:
        env.write(f"\nJWT_SECRET={secrets.token_urlsafe(48)}\n")
    print(f"signing secret written to {STACK_ENV}")


def sign_ins():
    saved = read_env(SIGN_INS)
    values = {key: os.environ.get(key) or saved.get(key) or default for key, default in
              (("ADMIN_USER", "admin"), ("ADMIN_PASS", secrets.token_urlsafe(12)),
               ("DEMO_PASS", secrets.token_urlsafe(12)))}
    if not re.fullmatch(r"\w+", values["ADMIN_USER"]):
        sys.exit("ADMIN_USER may hold letters, digits and underscores only")
    SIGN_INS.touch(mode=0o600)
    SIGN_INS.write_text("".join(f"{key}={value}\n" for key, value in values.items()))
    return values


def request(url, body=None):
    data = json.dumps(body).encode() if body is not None else None
    headers = {"Content-Type": "application/json"} if data else {}
    with urllib.request.urlopen(urllib.request.Request(url, data=data, headers=headers), timeout=30) as response:
        return response.read()


def wait_for(url, seconds=300):
    deadline = time.monotonic() + seconds
    while True:
        try:
            request(f"{url}/api/public/freelancers")
            return
        except OSError as error:
            if time.monotonic() > deadline:
                sys.exit(f"{url} did not answer within {seconds}s ({error}); see: docker compose logs backend")
            time.sleep(3)


def sql(statement):
    result = compose("exec", "-T", "postgres", "psql", "-X", "-At", "-v", "ON_ERROR_STOP=1",
                     "-U", "freelancer_user", "-d", "freelancer_db", "-c", statement,
                     capture_output=True, text=True)
    return result.stdout.strip()


def ensure_admin(url, user, password):
    # An account that already has this name is never promoted or changed.
    if sql(f"select count(*) from users where username = '{user}'") == "0":
        request(f"{url}/api/register",
                {"username": user, "email": f"{user}@ergohub.local", "password": password, "role": "CLIENT"})
        sql(f"update users set role = 'ADMIN', is_verified = true where username = '{user}'")
        print(f"administrator {user} created")
    try:
        request(f"{url}/api/login", {"username": user, "password": password})
    except urllib.error.HTTPError:
        sys.exit(f"cannot sign in as {user}: this installation already has that account.\n"
                 "Run again with ADMIN_USER and ADMIN_PASS set to an existing administrator.")


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--url", default="http://localhost:3000", help="address of the web application")
    parser.add_argument("--assets-zip", type=Path, help="use an already downloaded image archive")
    args = parser.parse_args()
    assets = Path(os.environ.get("SEED_ASSETS") or REPO / "seed-assets")

    step("1/5 demo images")
    fetch_assets(assets, args.assets_zip)

    step("2/5 start the stack (the first build takes several minutes)")
    ensure_secret()
    # Seeding signs up and signs in many accounts from one address.
    raised = {
        **os.environ,
        "APP_REGISTRATION_MAX_PER_HOUR": "200",
        "APP_LOGIN_MAX_FAILURES": "200",
        "APP_LOGIN_ACCOUNT_FREE_FAILURES": "200",
    }
    compose("up", "-d", "--build", env=raised)
    # The web server keeps the address of a replaced backend until it is recreated too.
    compose("up", "-d", "--force-recreate", "--no-deps", "frontend", env=raised)
    wait_for(args.url)

    step("3/5 administrator")
    values = sign_ins()
    ensure_admin(args.url, values["ADMIN_USER"], values["ADMIN_PASS"])

    step("4/5 seed the marketplace")
    env = {**os.environ, **values, "SEED_ASSETS": str(assets)}
    seed = [sys.executable, str(SCRIPTS / "seed_marketplace.py"), args.url]
    if subprocess.run(seed, env=env).returncode:
        sys.exit("seeding stopped; fix the cause above and run this script again")
    container = compose("ps", "-q", "postgres", capture_output=True, text=True).stdout.strip()
    if subprocess.run([sys.executable, str(SCRIPTS / "backdate_demo.py"), "--container", container]).returncode:
        print("the dates were left as they are")

    step("5/5 compare with the seed data")
    if subprocess.run([*seed, "--check"], env=env).returncode:
        sys.exit("the stack differs from the seed data, see the lines above")

    print(f"""
ErgoHub is ready: {args.url}

  administrator   {values['ADMIN_USER']} / {values['ADMIN_PASS']}
  demo accounts   password {values['DEMO_PASS']}
                  e.g. client panagiotis_karras, freelancer sofia_milioti (all names: scripts/dev/seed_history.py)

Saved in {SIGN_INS.relative_to(REPO)}. Every person and business in the data is fictional.
Stop with:   docker compose -f docker/docker-compose.yml down       (add -v to delete the data)""")


if __name__ == "__main__":
    try:
        main()
    except FileNotFoundError as error:
        sys.exit(f"{error.filename} not found; install Docker with the Compose plugin")
    except subprocess.CalledProcessError as error:
        sys.exit(f"\n'{' '.join(error.cmd[:3])} ...' failed, see the message above. A port that is already "
                 "in use is the usual cause; free it and run this script again.")
