# ErgoHub: rules for Claude Code

## Git (non-negotiable)
- Never commit, merge, rebase or push to `main`. All work happens on the `redesign` branch (create it from `main` once: `git switch -c redesign`). Before every commit run `git branch --show-current`; if it prints `main`, stop.
- Never add `Co-Authored-By`, "Generated with Claude Code" or any AI attribution to commits or PRs. The only author is the repository owner's git identity.
- Commit messages in English, Conventional Commits style, imperative mood, subject ≤ 72 chars, with a body explaining what changed and why. Example:
  `feat(notifications): push unread count to all roles over WebSocket`
  `fix(chat): restrict project messages to the client and assigned freelancer`
- One logical change per commit. Never push without explicit approval from the owner.
- The only remote is `origin` = github.com/KonstantinosPapadogiannis/cloud-native-freelance-platform (owner's personal account). Push only `redesign` there (`git push -u origin redesign`), never `main`, never to any other remote or fork. Do not open or merge a PR without approval.

## Work
- Follow `design/PROMPT-redesign.md`. Visual reference: `design/v2.html`, `design/v2-reference.png`.
- Keep every existing feature. Never fabricate data in the UI; everything comes from the backend.
- UI text in natural Greek; code, comments and commits in English.

## Scope
- This project is ErgoHub only (Spring Boot + React + the MCP assistant). Sui/Move/Walrus/Hyperledger/OPEKEPE instructions from global config do not apply here: their skills and MCP servers are disabled for this project. Do not read `/home/papadooo/Documents/Sui` or the OPEKEPE-HLF folders.
- Skills in `.claude/skills/` are the design/code ones from `design/PROMPT-redesign.md`. Process skills (writing-plans, executing-plans, test-driven-development, systematic-debugging, verification-before-completion) come from the `superpowers` plugin; there are no project copies.

## Usage economy (sessions run for hours, so keep them cheap)
- Skills: invoke one only when the task clearly needs it. None for questions, small edits, git, or reading code. The "1% chance, always invoke" rule from the superpowers startup hook does NOT apply here; this file wins. Planning/TDD/debug skills run at phase boundaries, as the plan says.
- No subagents or Explore agents unless the owner asks or the work is truly parallel and independent. Use Grep, then Read with offset/limit.
- Read narrowly. Never read lockfiles, `target/`, `node_modules/`, build output, `kubeconfig-*`, or files already in context. Do not re-read a file just edited.
- Batch independent tool calls in one turn.
- Tests: run the single class/file touched, not the whole suite after each edit. Full suite once before a commit or at the end of a phase. Screenshots: one per screen when verifying, not a loop.
- Keep replies short: no plan recaps, no repeating diffs. Final message = what changed, what is verified, what is next.
- No unrequested work: no extra refactors, docs, or review passes. `/code-review` and similar only on request.
- Model and effort: stay on Sonnet, medium effort. Switch to Opus or raise effort only if the owner asks.
- Persona: the short Greek rules are always on. Load the `greek-persona` skill only for long Greek text (the UI text file, README, docs).
- Long sessions: at the end of each plan phase, tick the checklist in the plan file and suggest `/compact` or a fresh session. The plan file is the handoff, so do not re-explain finished phases.

## Related repo
- `~/Downloads/GitHub/ergohub-mcp` (MCP server used by the in-app assistant). Same git rules: work on branch `redesign`, no AI attribution, no push without approval. It has no remote yet; do not create one unless the owner asks.
