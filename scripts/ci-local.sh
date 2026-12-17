#!/usr/bin/env bash
# Local mirror of the required GitHub checks, so a gate run never depends on
# GitHub Actions availability or billing.
#
#   scripts/ci-local.sh [--fast]
#
# Runs, in order: secret scan, tsc, lint, contributor hygiene, commit-message
# check (origin/main..HEAD), the vitest suite and, unless --fast is given, the
# Playwright e2e suite. Adds `docker compose config -q` when docker and .env
# exist. Exit code is the first failing gate; run it from any directory.
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."

e2e=true
for arg in "$@"; do
  case "$arg" in
    --fast) e2e=false ;;
    *) echo "usage: $0 [--fast]" >&2; exit 2 ;;
  esac
done

base="origin/main"
git rev-parse --verify -q "$base" >/dev/null || base="main"

step=0
run() {
  local name="$1"
  shift
  step=$((step + 1))
  echo
  echo "==> [$step] $name"
  local start=$SECONDS
  "$@"
  echo "    ok ($((SECONDS - start))s)"
}

scan_secrets() {
  if git grep -n -E "AUTH_SECRET=[a-f0-9]{32,}" -- '*.ts' '*.tsx' '*.yml' '*.yaml' '*.env*' '!*.example' 2>/dev/null; then
    echo "error: an AUTH_SECRET value appears in code" >&2
    return 1
  fi
  if git ls-files | grep -E '^\.env($|\.)' | grep -v '\.env\.example'; then
    echo "error: a .env file is tracked" >&2
    return 1
  fi
  echo "    no secrets in code blobs"
}

check_commits() {
  local block='claude|chatgpt|gpt-[0-9]|openai|anthropic|copilot|cursor[- ]ai|gemini|z\.ai|zai|codex|llama'
  local messages
  messages="$(git log "$base"..HEAD --format=%B)"
  if [[ -z "$messages" ]]; then
    echo "    no commits since $base"
    return 0
  fi
  if echo "$messages" | grep -qiE "$block"; then
    echo "error: a commit message references an AI agent/model" >&2
    return 1
  fi
  if echo "$messages" | grep -qiE 'Co-Authored-By:.*(bot|ai|agent)'; then
    echo "error: a Co-Authored-By trailer references an agent" >&2
    return 1
  fi
  echo "    commit messages clean ($base..HEAD)"
}

compose_check() {
  docker compose config -q
  echo "    docker compose config is valid"
}

run "secret scan" scan_secrets
run "type check (tsc)" bunx tsc --noEmit
run "lint" bun run lint
run "contributor hygiene" bash scripts/check-contributors.sh
run "commit messages" check_commits
run "test (unit + integration)" bun run test
if $e2e; then
  run "e2e (playwright)" bunx playwright test
fi
if [[ -f .env ]] && command -v docker >/dev/null; then
  run "compose config" compose_check
fi

echo
echo "CI-LOCAL OK ($step gates passed)"
