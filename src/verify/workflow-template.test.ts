import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  detectStackHint,
  renderProofWorkflow,
  renderRecordProofScript,
} from "./workflow-template.js";
import { parseVerifyProofConfig } from "./activities.js";

describe("detectStackHint", () => {
  it("picks macos for Xcode projects", () => {
    const hint = detectStackHint(["App.xcodeproj/project.pbxproj", "README.md"]);
    assert.equal(hint.runsOn, "macos-latest");
    assert.match(hint.startHint, /XCUITest|Maestro/i);
  });

  it("picks macos for Maestro flows", () => {
    const hint = detectStackHint(["maestro/login.yaml", "README.md"]);
    assert.equal(hint.runsOn, "macos-latest");
  });

  it("picks windows for .sln", () => {
    const hint = detectStackHint(["Tracker.sln", "src/App.cs"]);
    assert.equal(hint.runsOn, "windows-latest");
  });

  it("picks ubuntu for package.json (runs-on only; not a web recorder)", () => {
    const hint = detectStackHint(["package.json", "src/App.tsx"]);
    assert.equal(hint.runsOn, "ubuntu-latest");
  });

  it("defaults to ubuntu when stack is unknown", () => {
    const hint = detectStackHint(["README.md", "Makefile"]);
    assert.equal(hint.runsOn, "ubuntu-latest");
  });
});

describe("renderRecordProofScript", () => {
  it("is agent-first for every start hint (no Playwright / start_web_app)", () => {
    const webish = renderRecordProofScript("start web");
    const nativeish = renderRecordProofScript("start ios");
    for (const script of [webish, nativeish]) {
      assert.match(script, /agent-first|capture_with_agent/i);
      assert.doesNotMatch(script, /capture_with_playwright|npx playwright|start_web_app|is_next|preview --dry-run/i);
      assert.match(script, /Replace this script/i);
    }
  });

});

describe("renderProofWorkflow", () => {
  it("includes the four contract inputs plus upload_token", () => {
    const yml = renderProofWorkflow({
      workflowFileName: "factory-proof.yml",
      runsOn: "ubuntu-latest",
      startHint: "start the app",
    });
    for (const key of ["sha", "scenario", "pr_number", "upload_url", "upload_token"]) {
      assert.match(yml, new RegExp(key));
    }
    assert.match(yml, /runs-on: ubuntu-latest/);
    assert.match(yml, /continue-on-error: true/);
  });
});

describe("parseVerifyProofConfig", () => {
  it("defaults the workflow name", () => {
    assert.deepEqual(parseVerifyProofConfig({}), { workflow: "factory-proof.yml" });
  });

  it("reads verify.proof.workflow", () => {
    assert.deepEqual(
      parseVerifyProofConfig({
        verify: { proof: { workflow: ".github/workflows/my-proof.yml" } },
      }),
      { workflow: "my-proof.yml" },
    );
  });
});
