#!/usr/bin/env bash
# Contributor Hygiene Test (spec: docs/TESTING.md §4.1; policy: ADR-0022)
# Fails only if a commit author/committer identity names an AI agent, model or
# bot. Human identities are accepted. Report-only: never rewrites history.
#
# Run `bash scripts/check-contributors.sh --self-test` to check the heuristic
# against sample human and AI identities.
set -euo pipefail

if ! git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  echo "Not a git repository." >&2
  exit 2
fi

# Case-insensitive denylist. Token boundaries keep human names such as
# "Botan", "Aidin" or "Zainab" out; vendor/tool names match as substrings.
AI_IDENTITY_PATTERN='\[bot\]|(^|[^[:alnum:]])bot([^[:alnum:]]|$)|(^|[^[:alnum:]])ai([^[:alnum:]]|$)|(^|[^[:alnum:]])agent([^[:alnum:]]|$)|(^|[^[:alnum:]])assistant([^[:alnum:]]|$)|(^|[^[:alnum:]])gpt|chatgpt|openai|anthropic|claude|codex|copilot|cursor([^[:alnum:]]|$)|gemini|llama|qwen|deepseek|mistral|mixtral|(^|[^[:alnum:]])grok|(^|[^[:alnum:]])devin([^[:alnum:]]|$)|aider|openhands|(^|[^[:alnum:]])sweep([^[:alnum:]]|$)|tabnine|perplexity|windsurf|(^|[^[:alnum:]])replit|z\.ai|(^|[^[:alnum:]])zai([^[:alnum:]]|$)|(^|[^[:alnum:]])subq|ollama|huggingface|midjourney|stability[.-]?ai'

is_ai_identity() {
  printf '%s\n' "$1" | grep -qiE "$AI_IDENTITY_PATTERN"
}

if [ "${1:-}" = "--self-test" ]; then
  status=0
  for human in \
    "Mohammadreza Montajebi <mohammad.montajebii@gmail.com>" \
    "M0nt <67793307+montajebii@users.noreply.github.com>" \
    "GitHub <noreply@github.com>" \
    "Ali Rezaei <ali@example.com>" \
    "Botan Karimi <botan@example.com>" \
    "Zainab Ahmadi <zainab@example.com>"; do
    if is_ai_identity "$human"; then
      echo "FAIL (human flagged): $human"
      status=1
    fi
  done
  for ai in \
    "Claude <noreply@anthropic.com>" \
    "OpenAI <noreply@openai.com>" \
    "dependabot[bot] <49699333+dependabot[bot]@users.noreply.github.com>" \
    "GitHub Copilot <copilot@github.com>" \
    "Cursor Agent <agent@cursor.com>" \
    "Devin <devin@cognition.ai>" \
    "AI Assistant <assistant@example.com>"; do
    if ! is_ai_identity "$ai"; then
      echo "FAIL (AI not flagged): $ai"
      status=1
    fi
  done
  if [ "$status" -eq 0 ]; then
    echo "Self-test: OK"
  fi
  exit "$status"
fi

IDENTITIES=$(git log --all --format='%an <%ae>%n%cn <%ce>' | sort -u)
BAD=$(printf '%s\n' "$IDENTITIES" | grep -iE "$AI_IDENTITY_PATTERN" || true)

if [ -n "$BAD" ]; then
  echo "AI/bot contributor identity found:"
  printf '%s\n' "$BAD" | sed 's/^/  /'
  echo "Policy: docs/adr/0022-contributor-identity-ai-only-denylist.md (human identities are accepted; AI/agent/bot identities are not)."
  exit 1
fi

echo "Contributor hygiene: OK (no AI/bot identities in the Git history)."
