#!/usr/bin/env bash
# Zero-impact guard for the voice-mode branch.
# Compares the working tree with BASE and fails if anything outside the
# voice layer changed, if a secret pattern appears, or if the ElevenLabs
# voice ID leaks into a changed file or the frontend build.
# Never prints a key or the voice ID: only file names.
set -uo pipefail

BASE=${VOICE_GUARD_BASE:-a510cf3}
ENV_FILE=${VOICE_GUARD_ENV:-$HOME/.config/ergohub-voice/env}

cd "$(dirname "$0")" || exit 2
ROOT=$(git rev-parse --show-toplevel) || exit 2
cd "$ROOT" || exit 2
git rev-parse --verify --quiet "$BASE^{commit}" >/dev/null || { echo "ERROR base $BASE not found"; exit 2; }

fail=0
pass(){ printf 'PASS  %s\n' "$1"; }
bad(){ printf 'FAIL  %s\n' "$1"; fail=1; }
skip(){ printf 'SKIP  %s\n' "$1"; }
list(){ sed 's/^/      /'; }

PROTECTED=(
  assistant knowledge src/main/resources/db docker kubernetes pom.xml package-lock.json
  frontend/package.json frontend/package-lock.json frontend/src/hooks/useAssistant.ts frontend/src/api
  frontend/nginx-k8s.conf nginx-config-fix.yaml .mcp.json .claude
  ansible azure jenkins scripts .mvn mvnw mvnw.cmd
)

# Protected-path exceptions (plan section 9, item 10): the build-time voice switch.
PROTECTED_EXCEPT=(
  ':(exclude)docker/Dockerfile.frontend'
)

# Existing files that the plan (section 9) allows to change.
ALLOWED_MODIFIED=(
  frontend/src/components/assistant/AssistantPanel.tsx
  frontend/src/components/assistant/AssistantLauncher.tsx
  frontend/src/App.tsx
  frontend/src/layouts/RoleShell.tsx
  frontend/src/layouts/__tests__/RoleShell.test.tsx
  frontend/src/lib/forgetUser.ts
  frontend/vite.config.ts
  frontend/src/vite-env.d.ts
  frontend/eslint.config.js
  src/main/resources/application.properties
)

# Where new files may appear (ERE, matched against repo-relative paths).
ALLOWED_NEW_RE=(
  '^frontend/src/voice/'
  '^frontend/src/components/assistant/__tests__/(__snapshots__/)?AssistantPanel\.voice(On|Off)\.test\.tsx(\.snap)?$'
  '^frontend/src/layouts/SignedInLayout\.tsx$'
  '^frontend/src/layouts/__tests__/SignedInLayout\.test\.tsx$'
  '^frontend/e2e/voice[^/]*$'
  '^frontend/e2e/fixtures/voice/'
  '^src/main/java/dit/hua/gr/backend/voice/'
  '^src/test/java/dit/hua/gr/backend/voice/'
  '^tools/'
  '^docs/superpowers/plans/2026-12-13-voice-mode\.md$'
  '^docs/superpowers/reports/[^/]*voice[^/]*$'
)

DIFF=$(git diff --no-renames --name-status "$BASE" --) || exit 2
UNTRACKED=$(git ls-files --others --exclude-standard) || exit 2

# 1. BASE is an ancestor of HEAD
if git merge-base --is-ancestor "$BASE" HEAD; then
  pass "1 base $BASE is an ancestor of HEAD"
else
  bad "1 base $BASE is not an ancestor of HEAD"
fi

# 2. Nothing changed or added under protected paths
hits=$( { git diff --no-renames --name-only "$BASE" -- "${PROTECTED[@]}" "${PROTECTED_EXCEPT[@]}"
          git ls-files --others --exclude-standard -- "${PROTECTED[@]}" "${PROTECTED_EXCEPT[@]}"; } | sort -u )
if [[ -z $hits ]]; then
  pass "2 protected paths untouched"
else
  bad "2 protected paths changed:"; printf '%s\n' "$hits" | list
fi

# 3. Status M only for the allowed files, no D (or any other status) anywhere
offending=""
new_files=""
while IFS=$'\t' read -r st path; do
  [[ -z ${st:-} ]] && continue
  case $st in
    M)
      ok=0
      for a in "${ALLOWED_MODIFIED[@]}"; do [[ $path == "$a" ]] && ok=1 && break; done
      [[ $path == docker/Dockerfile.frontend ]] && ok=1
      (( ok )) || offending+="M $path"$'\n' ;;
    A) new_files+="$path"$'\n' ;;
    *) offending+="$st $path"$'\n' ;;
  esac
done <<< "$DIFF"
if [[ -z $offending ]]; then
  pass "3 only allowed files modified, nothing deleted"
else
  bad "3 unexpected status:"; printf '%s' "$offending" | list
fi

# 4. New files (committed or untracked) only in the allowed places
new_files+="$UNTRACKED"
outside=""
while IFS= read -r f; do
  [[ -z $f ]] && continue
  ok=0
  for re in "${ALLOWED_NEW_RE[@]}"; do [[ $f =~ $re ]] && ok=1 && break; done
  (( ok )) || outside+="$f"$'\n'
done <<< "$new_files"
if [[ -z $outside ]]; then
  pass "4 new files only in allowed places"
else
  bad "4 new files outside the allowed places:"; printf '%s' "$outside" | list
fi

# 5. application.properties: only added app.voice.* lines, comments or blank lines
PROPS=src/main/resources/application.properties
props_bad=$(git diff -U0 "$BASE" -- "$PROPS" | grep -vE '^(\+\+\+|---|@@|diff |index )' \
  | grep -vE '^\+(app\.voice\.|[[:space:]]*[#!]|[[:space:]]*$)')
if [[ -z $props_bad ]]; then
  pass "5 $PROPS has only app.voice.* additions"
else
  bad "5 $PROPS has other changes ($(printf '%s\n' "$props_bad" | wc -l) lines)"
fi

# Files that exist in the tree and differ from BASE or are new.
changed=$( { printf '%s\n' "$DIFF" | awk -F'\t' '$1 != "D" && $2 != "" {print $2}'
             printf '%s\n' "$UNTRACKED"; } | sed '/^$/d' | sort -u )
mapfile -t CHANGED < <(printf '%s\n' "$changed" | while IFS= read -r f; do [[ -f $f ]] && printf '%s\n' "$f"; done)
DIST=frontend/dist

# 6. Secret patterns in changed/new files and in the build
SECRET_RE='sk_[A-Za-z0-9]{16,}|xi-api-key["'"'"' ]*[:=]["'"'"' ]*[A-Za-z0-9_]{16,}'
leaks=""
(( ${#CHANGED[@]} )) && leaks+=$(grep -lE -- "$SECRET_RE" "${CHANGED[@]}" 2>/dev/null)$'\n'
[[ -d $DIST ]] && leaks+=$(grep -rlE -- "$SECRET_RE" "$DIST" 2>/dev/null)
leaks=$(printf '%s\n' "$leaks" | sed '/^$/d')
scope="${#CHANGED[@]} changed files"; [[ -d $DIST ]] && scope+=" + $DIST"
if [[ -z $leaks ]]; then
  pass "6 no secret patterns ($scope)"
else
  bad "6 secret pattern found in:"; printf '%s\n' "$leaks" | list
fi

# 7. Voice ID never in changed/new files or the build
if [[ ! -r $ENV_FILE ]]; then
  skip "7 voice id check: no env file"
else
  vid=$(grep -m1 '^ELEVENLABS_VOICE_ID=' "$ENV_FILE" | cut -d= -f2- | tr -d '\r"'"'"'[:space:]')
  if [[ -z $vid ]]; then
    skip "7 voice id check: no ELEVENLABS_VOICE_ID value in env file"
  else
    vleaks=""
    (( ${#CHANGED[@]} )) && vleaks+=$(grep -lF -- "$vid" "${CHANGED[@]}" 2>/dev/null)$'\n'
    [[ -d $DIST ]] && vleaks+=$(grep -rlF -- "$vid" "$DIST" 2>/dev/null)
    vleaks=$(printf '%s\n' "$vleaks" | sed '/^$/d')
    if [[ -z $vleaks ]]; then
      pass "7 voice id absent ($scope)"
    else
      bad "7 voice id found in:"; printf '%s\n' "$vleaks" | list
    fi
  fi
  unset vid
fi

exit $fail
