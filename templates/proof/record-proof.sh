#!/usr/bin/env bash
set -euo pipefail
# Factory-generated recorder stub (agent-first).
# Start the application the usual way for this repo, then capture proof media under ./proof/ (adapter owns how).
# Contract: leave at least one real screenshot/video under ./proof/ (not a 1×1 stub).
# Replace this script with a stack adapter (Playwright, XCUITest, Maestro, desktop automation, …) if you prefer.
# SCENARIO, CURSOR_API_KEY, ANTHROPIC_API_KEY, ADMIN_PASSWORD, PROOF_BASE_URL come from the workflow.

mkdir -p proof
printf '%s\n' "${SCENARIO:-}" > proof/scenario.txt

capture_with_agent() {
  local prompt
  prompt="You are recording proof that a product change works.

Scenario:
$SCENARIO

Follow the stack hint in this script's header comments.
Drive the happy path in the scenario.
Save one or more real screenshots (PNG/JPEG) or a short video under ./proof/.
Do not write a 1x1 placeholder image. The files must show the actual UI.
Then exit."

  if [ -n "${CURSOR_API_KEY:-}" ]; then
    if ! command -v cursor-agent >/dev/null 2>&1; then
      curl -fsSL https://cursor.com/install | bash || true
      export PATH="$HOME/.local/bin:$PATH"
    fi
    if command -v cursor-agent >/dev/null 2>&1; then
      cursor-agent -p --force "$prompt" || true
      return 0
    fi
  fi
  if [ -n "${ANTHROPIC_API_KEY:-}" ] && command -v claude >/dev/null 2>&1; then
    claude -p "$prompt" --allowedTools "Bash,Read,Write" || true
  fi
}

has_real_media() {
  shopt -s nullglob
  local f size
  for f in proof/*; do
    [ -f "$f" ] || continue
    case "$f" in
      *.png|*.jpg|*.jpeg|*.gif|*.webp|*.mp4|*.webm|*.mov)
        size=$(wc -c < "$f" | tr -d ' ')
        # Reject tiny stubs (1×1 PNGs are ~70 bytes).
        if [ "$size" -ge 2048 ]; then
          return 0
        fi
        ;;
    esac
  done
  return 1
}

capture_with_agent || true

if ! has_real_media; then
  echo "No real screenshot/video in proof/ — replace .factory/record-proof.sh with a product adapter or supply CURSOR_API_KEY/ANTHROPIC_API_KEY for agent capture." >&2
  ls -la proof >&2 || true
  exit 1
fi

exit 0
