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

## Related repo
- `~/Downloads/GitHub/ergohub-mcp` (MCP server used by the in-app assistant). Same git rules: work on branch `redesign`, no AI attribution, no push without approval. It has no remote yet; do not create one unless the owner asks.
