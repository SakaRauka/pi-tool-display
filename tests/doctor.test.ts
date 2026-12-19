import assert from "node:assert/strict";
import { homedir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import type { ExtensionCommandContext } from "@earendil-works/pi-coding-agent";
import { handleToolDisplayArgs } from "../src/config-modal.ts";
import { getToolDisplayConfigPath } from "../src/config-store.ts";
import {
  buildDoctorReport,
  collectDoctorInfo,
  inspectConfigFile,
} from "../src/doctor.ts";
import { DEFAULT_TOOL_DISPLAY_CONFIG } from "../src/types.ts";

test("test agents run against an isolated PI_CODING_AGENT_DIR", () => {
  const configured = process.env.PI_CODING_AGENT_DIR ?? "";
  assert.match(configured, /pi-tool-display-test-agent-/);
  assert.notEqual(configured, join(homedir(), ".pi", "agent"));
  assert.equal(getToolDisplayConfigPath().startsWith(configured), true);
});

test("collectDoctorInfo and buildDoctorReport describe paths, capabilities and APIs", () => {
  const info = collectDoctorInfo(
    {
      getAllTools: () => [{ name: "codemode" }, { name: "read" }],
      registerToolRenderer: () => {},
      registerMarkdownTransformer: () => {},
    },
    DEFAULT_TOOL_DISPLAY_CONFIG,
    { hasMcpTooling: true, hasRtkOptimizer: false },
    { setHiddenThinkingLabel: () => {} },
    process.cwd(),
  );
  const report = buildDoctorReport(info).join("\n");

  assert.match(report, /pi-tool-display doctor/);
  assert.match(report, /user config: .*pi-tool-display\.json/);
  assert.match(report, /project config: .*\.pi[/\\]pi-tool-display\.json/);
  assert.match(report, /mcp=yes, rtk=no, codemode=yes/);
  assert.match(report, /claimed built-ins: read, grep, find, ls, bash, edit, write/);
  assert.match(report, /registerToolRenderer=yes/);
  assert.match(report, /registerMarkdownTransformer=yes/);
  assert.match(report, /setHiddenThinkingLabel=yes/);
  assert.match(report, /recent debug error 1: none/);
});

test("inspectConfigFile reports missing and invalid files", () => {
  const missing = inspectConfigFile(join(process.env.PI_CODING_AGENT_DIR ?? "", "missing.json"));
  assert.equal(missing.exists, false);
  assert.equal(missing.valid, false);
});

test("doctor command prints the report lines through the controller", () => {
  const notifications: Array<{ message: string; level: string }> = [];
  const ctx = {
    hasUI: false,
    ui: {
      notify: (message: string, level: string): void => {
        notifications.push({ message, level });
      },
    },
  } as unknown as ExtensionCommandContext;
  const controller = {
    getConfig: () => DEFAULT_TOOL_DISPLAY_CONFIG,
    setConfig: () => {},
    getCapabilities: () => ({ hasMcpTooling: false, hasRtkOptimizer: false }),
    getDoctorLines: () => ["line one", "line two"],
  };

  const handled = handleToolDisplayArgs("doctor", ctx, controller);

  assert.equal(handled, true);
  assert.equal(notifications.length, 1);
  assert.equal(notifications[0].message, "line one\nline two");
});
