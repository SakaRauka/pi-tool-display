import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const testAgentDir = mkdtempSync(join(tmpdir(), "pi-tool-display-test-agent-"));
process.env.PI_CODING_AGENT_DIR = testAgentDir;

process.once("exit", () => {
	rmSync(testAgentDir, { recursive: true, force: true });
});
