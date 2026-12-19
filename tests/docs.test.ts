import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { normalizeToolDisplayConfig } from "../src/config-store.ts";
import { DEFAULT_TOOL_DISPLAY_CONFIG } from "../src/types.ts";

const root = join(import.meta.dirname, "..");

test("README documents every top-level config key and receipt sub-key", () => {
	const readme = readFileSync(join(root, "README.md"), "utf8");
	for (const key of Object.keys(DEFAULT_TOOL_DISPLAY_CONFIG)) {
		assert.ok(readme.includes(`\`${key}\``), `README is missing config key ${key}`);
	}
	for (const key of Object.keys(DEFAULT_TOOL_DISPLAY_CONFIG.aggregateReceipt)) {
		assert.ok(
			readme.includes(`\`aggregateReceipt.${key}\``),
			`README is missing aggregateReceipt.${key}`,
		);
	}
	for (const toolName of Object.keys(DEFAULT_TOOL_DISPLAY_CONFIG.registerToolOverrides)) {
		assert.ok(readme.includes(toolName), `README is missing built-in ${toolName}`);
	}
});

test("README covers architecture, migration and troubleshooting", () => {
	const readme = readFileSync(join(root, "README.md"), "utf8");
	assert.match(readme, /## Architecture/);
	assert.match(readme, /## Migration/);
	assert.match(readme, /## Troubleshooting/);
	assert.match(readme, /RunLedger/);
	assert.match(readme, /pi-tool-display-next\.json/);
	assert.match(readme, /extensions\/pi-tool-display\/config\.json/);
	assert.match(readme, /\/tool-display doctor/);
});

test("config example contains every top-level key with valid defaults", () => {
	const raw = JSON.parse(readFileSync(join(root, "config", "config.example.json"), "utf8")) as Record<string, unknown>;
	for (const key of Object.keys(DEFAULT_TOOL_DISPLAY_CONFIG)) {
		assert.ok(key in raw, `config example is missing key ${key}`);
	}
	for (const key of Object.keys(DEFAULT_TOOL_DISPLAY_CONFIG.aggregateReceipt)) {
		const receipt = raw.aggregateReceipt as Record<string, unknown>;
		assert.ok(key in receipt, `config example is missing aggregateReceipt.${key}`);
	}
	const normalized = normalizeToolDisplayConfig(raw);
	const expected = normalizeToolDisplayConfig(DEFAULT_TOOL_DISPLAY_CONFIG);
	assert.deepEqual(
		{ ...normalized, customToolOverrides: {} },
		{ ...expected, customToolOverrides: {} },
	);
});
