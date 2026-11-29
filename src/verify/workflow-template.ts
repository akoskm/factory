import type { ProofSidecar } from "./types.js";

/** Coarse bootstrap hint only — Actions `runs-on` + start hint. Product owns the real recorder. */
export type StackHint = {
  runsOn: string;
  startHint: string;
  requiredSecrets: string[];
};

/** Detect Actions runner + start hint from repo file names (not a recorder/platform enum). */
export function detectStackHint(paths: string[]): StackHint {
  const lower = paths.map((p) => p.toLowerCase());
  const has = (re: RegExp) => lower.some((p) => re.test(p));

  if (
    has(/\.xcodeproj\b/) ||
    has(/\.xcworkspace\b/) ||
    has(/package\.swift$/) ||
    has(/\.xctestplan$/) ||
    has(/maestro\/.+\.ya?ml$/)
  ) {
    return {
      runsOn: "macos-latest",
      startHint:
        "Build with xcodebuild (or Maestro), boot the simulator, then capture with XCUITest/Maestro/agent. Leave real screenshots/video under ./proof/.",
      requiredSecrets: [],
    };
  }
  if (has(/\.sln$/) || has(/\.csproj$/) || has(/wpf|winui|maui/)) {
    return {
      runsOn: "windows-latest",
      startHint:
        "Build and launch the desktop app, then capture with UI automation or an agent. Leave real screenshots/video under ./proof/.",
      requiredSecrets: [],
    };
  }
  if (has(/package\.json$/)) {
    return {
      runsOn: "ubuntu-latest",
      startHint: "Run npm ci, start the web app, then capture screenshots of the scenario.",
      requiredSecrets: [],
    };
  }
  return {
    runsOn: "ubuntu-latest",
    startHint:
      "Start the application the usual way for this repo, then capture proof media under ./proof/ (adapter owns how).",
    requiredSecrets: [],
  };
}

export function renderProofWorkflow(input: {
  workflowFileName: string;
  runsOn: string;
  startHint: string;
}): string {
  const name = input.workflowFileName.replace(/\.yml$/i, "");
  return `name: ${name}

on:
  workflow_dispatch:
    inputs:
      sha:
        description: Commit SHA to check out
        required: true
        type: string
      scenario:
        description: Behavior to record
        required: true
        type: string
      pr_number:
        description: Feature pull request number
        required: true
        type: string
      upload_url:
        description: Factory proof upload URL
        required: true
        type: string
      upload_token:
        description: Bearer token for Factory upload
        required: true
        type: string

jobs:
  proof:
    runs-on: ${input.runsOn}
    permissions:
      contents: read
    steps:
      - name: Checkout feature SHA
        uses: actions/checkout@v4
        with:
          ref: \${{ inputs.sha }}

      - name: Record behavior
        env:
          SCENARIO: \${{ inputs.scenario }}
          UPLOAD_URL: \${{ inputs.upload_url }}
          UPLOAD_TOKEN: \${{ inputs.upload_token }}
          CURSOR_API_KEY: \${{ secrets.CURSOR_API_KEY }}
          ANTHROPIC_API_KEY: \${{ secrets.ANTHROPIC_API_KEY }}
          ADMIN_PASSWORD: \${{ secrets.ADMIN_PASSWORD }}
          PROOF_BASE_URL: \${{ secrets.PROOF_BASE_URL }}
        run: |
          set -euo pipefail
          chmod +x .factory/record-proof.sh || true
          # ${input.startHint}
          if [ -x .factory/record-proof.sh ]; then
            .factory/record-proof.sh
          else
            mkdir -p proof
            printf '%s\\n' "\$SCENARIO" > proof/scenario.txt
            echo "record-proof.sh missing — wrote scenario only" >&2
            exit 1
          fi

      - name: Upload proof to Factory
        if: always()
        # Dead tunnel must not fail the job — Actions artifacts are the fallback.
        continue-on-error: true
        env:
          UPLOAD_URL: \${{ inputs.upload_url }}
          UPLOAD_TOKEN: \${{ inputs.upload_token }}
        run: |
          set -euo pipefail
          if [ ! -d proof ]; then exit 0; fi
          shopt -s nullglob
          for f in proof/*; do
            [ -f "\$f" ] || continue
            curl -fsS -X POST "\$UPLOAD_URL" \\
              -H "Authorization: Bearer \$UPLOAD_TOKEN" \\
              -F "file=@\$f"
          done

      - name: Keep Actions artifacts as fallback
        if: always()
        uses: actions/upload-artifact@v4
        with:
          name: factory-proof
          path: proof/
          if-no-files-found: ignore
`;
}

const AGENT_AND_MEDIA_HELPERS = `
capture_with_agent() {
  local prompt
  prompt="You are recording proof that a product change works.

Scenario:
\$SCENARIO

Follow the stack hint in this script's header comments.
Drive the happy path in the scenario.
Save one or more real screenshots (PNG/JPEG) or a short video under ./proof/.
Do not write a 1x1 placeholder image. The files must show the actual UI.
Then exit."

  if [ -n "\${CURSOR_API_KEY:-}" ]; then
    if ! command -v cursor-agent >/dev/null 2>&1; then
      curl -fsSL https://cursor.com/install | bash || true
      export PATH="\$HOME/.local/bin:\$PATH"
    fi
    if command -v cursor-agent >/dev/null 2>&1; then
      cursor-agent -p --force "\$prompt" || true
      return 0
    fi
  fi
  if [ -n "\${ANTHROPIC_API_KEY:-}" ] && command -v claude >/dev/null 2>&1; then
    claude -p "\$prompt" --allowedTools "Bash,Read,Write" || true
  fi
}

has_real_media() {
  shopt -s nullglob
  local f size
  for f in proof/*; do
    [ -f "\$f" ] || continue
    case "\$f" in
      *.png|*.jpg|*.jpeg|*.gif|*.webp|*.mp4|*.webm|*.mov)
        size=\$(wc -c < "\$f" | tr -d ' ')
        # Reject tiny stubs (1×1 PNGs are ~70 bytes).
        if [ "\$size" -ge 2048 ]; then
          return 0
        fi
        ;;
    esac
  done
  return 1
}
`.trim();

/** Agent-first bootstrap for every stack. Product may replace with Playwright/XCUITest/etc. */
export function renderRecordProofScript(startHint: string): string {
  return `#!/usr/bin/env bash
set -euo pipefail
# Factory-generated recorder stub (agent-first).
# ${startHint}
# Contract: leave at least one real screenshot/video under ./proof/ (not a 1×1 stub).
# Replace this script with a stack adapter (Playwright, XCUITest, Maestro, desktop automation, …) if you prefer.

mkdir -p proof
printf '%s\\n' "\${SCENARIO:-}" > proof/scenario.txt

${AGENT_AND_MEDIA_HELPERS}

capture_with_agent || true

if ! has_real_media; then
  echo "No real screenshot/video in proof/ — replace .factory/record-proof.sh with a product adapter or supply CURSOR_API_KEY/ANTHROPIC_API_KEY for agent capture." >&2
  ls -la proof >&2 || true
  exit 1
fi

exit 0
`;
}

export function renderProofSidecar(hint: {
  runsOn: string;
  requiredSecrets: string[];
}): string {
  const sidecar: ProofSidecar = {
    runsOn: hint.runsOn,
    requiredSecrets: hint.requiredSecrets.length
      ? hint.requiredSecrets
      : hint.runsOn.includes("macos") || hint.runsOn.includes("windows")
        ? []
        : [],
  };
  return `${JSON.stringify(sidecar, null, 2)}\n`;
}
