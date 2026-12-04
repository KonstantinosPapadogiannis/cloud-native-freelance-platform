# Local development scripts

All of these are for local stacks only.

| Script | What it does |
|---|---|
| `demo.py` | One command: downloads the images, starts the stack, creates the administrator, seeds, backdates and checks |
| `package_demo_assets.py` | Builds the image archive attached to the `demo-assets-v1` release (maintainers only) |
| `seed_demo_users.py` | Creates and approves two accounts, `demo_client` and `demo_freelancer` |
| `prepare_seed_images.py` | Crops and resizes the demo images into `seed-assets/processed/` |
| `render_demo_art.cjs` | Draws the listing posters, portfolio images and business logos |
| `seed_marketplace.py` | Fills a stack with the demo marketplace |
| `backdate_demo.py` | Spreads the dates of the demo marketplace over the past months (edits the database) |

## Demo marketplace

Most readers only need `python3 scripts/dev/demo.py` on a fresh clone; see the README, "Shortcut: the demo
marketplace". The rest of this section describes the scripts it runs, for use on a stack you started yourself.

`seed_marketplace.py` reads `seed_marketplace.json` (the core ten stories) and `seed_history.py` (the
marketplace's past and its open listings) and creates, through the public HTTP API:

- 18 clients and 10 freelancers, each approved by an admin, with a name and a photo or logo
- 10 freelancer profiles with 2 portfolio items each
- 61 projects with posters and applications: 42 completed, 5 in progress, 12 open, 2 awaiting approval
- chat messages, and 79 reviews with ratings from poor to excellent on the completed projects

Everyone and every business in the data is fictional. Addresses use the reserved `.example` domain.

### Prerequisites

- A running stack (frontend or backend URL on `localhost`).
- An admin account on that stack.
- Python 3.10 or newer; no packages. `prepare_seed_images.py` also needs ImageMagick.
- The images. `seed-assets/` is not tracked by Git: it holds `manifest.json` and `processed/`, which `demo.py`
  downloads from the release (the originals stay with the maintainer). Point `SEED_ASSETS` or `--assets` elsewhere if it lives outside the repository.
  The seed stops before writing anything if an image differs from the checksum in the manifest.
- Registration is limited per address (`APP_REGISTRATION_MAX_PER_HOUR`, default 20). The seed registers
  28 accounts, so raise the limit.

### Run

```bash
export ADMIN_USER=...  ADMIN_PASS=...  DEMO_PASS=...   # DEMO_PASS: shared by the 28 demo accounts
python3 scripts/dev/seed_marketplace.py http://localhost:8088
python3 scripts/dev/seed_marketplace.py http://localhost:8088 --check
```

`--check` writes nothing. It signs in, compares the stack with the data file (accounts, profiles, images,
project states, applications, messages, reviews) and exits non-zero on any difference.

### Re-running

The seed creates only what is missing, so it can be repeated after an interruption; a complete stack
gets `0 write request(s)`. It identifies accounts by username, projects by client and title, portfolio
items by title, messages by sender and text, reviews by author, and applications by freelancer.

It never deletes or edits. It stops if a username already belongs to someone with another email or role,
or if a seeded project was denied or has expired. Deadlines in the data file are for 4 December 2026;
seeding later moves them forward by the days that have passed.

The script does not wipe a database. Take a backup and clear the old data yourself first if you want a
stack that holds only the demo marketplace.

### What the data looks like

The API stamps every record with the time of the seed. To spread the history over the past months, back up
the database and then run:

```bash
python3 scripts/dev/backdate_demo.py --container <postgres container> --dry-run
python3 scripts/dev/backdate_demo.py --container <postgres container>
```

It moves the dates of accounts, projects, applications, messages, reviews, portfolio items, notifications
and mails according to `age`, `took` and `late` in the seed data, marks notifications older than three days
as read, and moves the deadlines of completed projects only. Everything happens in one transaction, only for
accounts on `@ergodemo.example`; it refuses to run if more than a few accounts are neither demo accounts nor
admins. Running it again recomputes the dates from the current time.

The running projects keep their latest chat message unread, so unread badges show up. After a run that
created something, the admin's notifications are marked read.
