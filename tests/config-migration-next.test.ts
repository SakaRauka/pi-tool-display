import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { resolvePiAgentDir } from "../src/agent-dir.ts";

test("default load imports noctrex pi-tool-display-next.json before the older extension config", async () => {
  const agentDir = resolvePiAgentDir();
  const nextFile = join(agentDir, "pi-tool-display-next.json");
  const oldFile = join(agentDir, "extensions", "pi-tool-display", "config.json");
  const newFile = join(agentDir, "pi-tool-display.json");
  mkdirSync(join(agentDir, "extensions", "pi-tool-display"), { recursive: true });
  writeFileSync(nextFile, JSON.stringify({ previewLines: 3 }), "utf8");
  writeFileSync(oldFile, JSON.stringify({ previewLines: 7 }), "utf8");

  const { loadToolDisplayConfig } = await import("../src/config-store.ts");
  const result = loadToolDisplayConfig();

  assert.equal(result.error, undefined);
  assert.equal(result.config.previewLines, 3);
  assert.equal(existsSync(newFile), true);
  assert.equal(JSON.parse(readFileSync(newFile, "utf8")).previewLines, 3);
  assert.equal(JSON.parse(readFileSync(oldFile, "utf8")).previewLines, 7);
});
