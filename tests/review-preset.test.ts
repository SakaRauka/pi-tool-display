import assert from "node:assert/strict";
import test from "node:test";
import type { ExtensionCommandContext } from "@earendil-works/pi-coding-agent";
import { handleToolDisplayArgs } from "../src/config-modal.ts";
import {
	detectToolDisplayPreset,
	getToolDisplayPresetConfig,
	parseToolDisplayPreset,
	TOOL_DISPLAY_PRESETS,
} from "../src/presets.ts";
import { DEFAULT_TOOL_DISPLAY_CONFIG, type ToolDisplayConfig } from "../src/types.ts";

test("review preset is registered, parsed and detected", () => {
	assert.ok(TOOL_DISPLAY_PRESETS.includes("review"));
	assert.equal(parseToolDisplayPreset(" Review "), "review");
	const config = getToolDisplayPresetConfig("review");
	assert.equal(detectToolDisplayPreset(config), "review");
	assert.notEqual(detectToolDisplayPreset(config), "custom");
});

test("review preset sets review-oriented output modes and aggregate layout", () => {
	const config = getToolDisplayPresetConfig("review");
	assert.equal(config.readOutputMode, "hidden");
	assert.equal(config.searchOutputMode, "count");
	assert.equal(config.bashOutputMode, "summary");
	assert.equal(config.mcpOutputMode, "summary");
	assert.equal(config.toolCallLayout, "aggregate");
	assert.equal(config.aggregateFoldMessages, true);
	assert.equal(config.aggregateShowDiffs, true);
	assert.equal(config.aggregateReceipt.duration, true);
	assert.equal(config.aggregateReceipt.tokens, true);
	assert.equal(config.aggregateReceipt.cacheReads, true);
	assert.equal(config.aggregateReceipt.localTime, true);
	assert.equal(config.diffWordWrap, DEFAULT_TOOL_DISPLAY_CONFIG.diffWordWrap);
});

test("/tool-display preset review applies the review preset", () => {
	let config: ToolDisplayConfig = {
		...DEFAULT_TOOL_DISPLAY_CONFIG,
		registerToolOverrides: { ...DEFAULT_TOOL_DISPLAY_CONFIG.registerToolOverrides },
	};
	const notifications: string[] = [];
	const ctx = {
		hasUI: false,
		ui: { notify: (message: string) => notifications.push(message) },
	} as unknown as ExtensionCommandContext;
	const controller = {
		getConfig: () => config,
		setConfig: (next: ToolDisplayConfig) => {
			config = next;
		},
		getCapabilities: () => ({ hasMcpTooling: true, hasRtkOptimizer: false }),
	};
	handleToolDisplayArgs("preset review", ctx, controller);
	assert.equal(config.toolCallLayout, "aggregate");
	assert.equal(config.aggregateFoldMessages, true);
	assert.equal(config.searchOutputMode, "count");
	assert.match(notifications[0] ?? "", /review/);
});
