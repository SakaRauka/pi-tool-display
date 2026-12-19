import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import type { ExtensionCommandContext } from "@earendil-works/pi-coding-agent";
import {
	buildInspectorSettings,
	buildLivePreview,
	exportToolDisplayConfig,
	handleToolDisplayArgs,
	TOOL_DISPLAY_MODAL_TABS,
} from "../src/config-modal.ts";
import { inspectTool } from "../src/inspector.ts";
import { normalizeToolDisplayConfig } from "../src/config-store.ts";
import { DEFAULT_TOOL_DISPLAY_CONFIG, type ToolDisplayConfig } from "../src/types.ts";

interface Notification {
	message: string;
	level: string;
}

function createController(overrides: Partial<ToolDisplayConfig> = {}) {
	let config: ToolDisplayConfig = {
		...DEFAULT_TOOL_DISPLAY_CONFIG,
		...overrides,
		registerToolOverrides: { ...DEFAULT_TOOL_DISPLAY_CONFIG.registerToolOverrides },
	};
	const notifications: Notification[] = [];
	const ctx = {
		hasUI: false,
		ui: {
			notify: (message: string, level: string): void => {
				notifications.push({ message, level });
			},
		},
	} as unknown as ExtensionCommandContext;
	const controller = {
		getConfig: () => config,
		setConfig: (next: ToolDisplayConfig): void => {
			config = next;
		},
		getCapabilities: () => ({ hasMcpTooling: true, hasRtkOptimizer: true }),
		inspectTool: (toolName: string) => [`inspected:${toolName}`],
	};
	return { controller, ctx, notifications, getConfig: () => config };
}

test("inspect command prints controller inspection lines", () => {
	const { controller, ctx, notifications } = createController();
	const handled = handleToolDisplayArgs("inspect read", ctx, controller);
	assert.equal(handled, true);
	assert.equal(notifications[0]?.message, "inspected:read");
});

test("inspect without a tool name warns with usage", () => {
	const { controller, ctx, notifications } = createController();
	handleToolDisplayArgs("inspect", ctx, controller);
	assert.equal(notifications[0]?.level, "warning");
	assert.match(notifications[0]?.message ?? "", /inspect <tool-name>/);
});

test("layout command switches between individual and aggregate", () => {
	const { controller, ctx, getConfig } = createController();
	handleToolDisplayArgs("layout aggregate", ctx, controller);
	assert.equal(getConfig().toolCallLayout, "aggregate");
	handleToolDisplayArgs("layout individual", ctx, controller);
	assert.equal(getConfig().toolCallLayout, "individual");
});

test("layout command rejects unknown values", () => {
	const { controller, ctx, notifications, getConfig } = createController();
	handleToolDisplayArgs("layout sideways", ctx, controller);
	assert.equal(getConfig().toolCallLayout, "individual");
	assert.equal(notifications[0]?.level, "warning");
	assert.match(notifications[0]?.message ?? "", /individual\|aggregate/);
});

test("export command writes effective normalized config JSON to the requested path", () => {
	const dir = mkdtempSync(join(tmpdir(), "pi-tool-display-export-"));
	const target = join(dir, "nested", "config.json");
	try {
		const { controller, ctx, notifications } = createController({
			previewLines: 12,
			bashCommandCollapsedLines: 5,
		});
		handleToolDisplayArgs(`export ${target}`, ctx, controller);
		const exported = JSON.parse(readFileSync(target, "utf8")) as ToolDisplayConfig;
		assert.equal(exported.previewLines, 12);
		assert.equal(exported.bashCommandCollapsedLines, 5);
		assert.equal(exported.toolCallLayout, "individual");
		assert.match(notifications[0]?.message ?? "", /Exported effective config/);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test("exportToolDisplayConfig reports write failures", () => {
	const dir = mkdtempSync(join(tmpdir(), "pi-tool-display-export-fail-"));
	try {
		const blocked = join(dir, "file");
		exportToolDisplayConfig(DEFAULT_TOOL_DISPLAY_CONFIG, join(dir, "ok.json"));
		const result = exportToolDisplayConfig(DEFAULT_TOOL_DISPLAY_CONFIG, join(dir, "ok.json", "child.json"));
		assert.equal(result.success, false);
		assert.ok(result.error);
		void blocked;
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test("all configurable keys are exposed across modal tabs", () => {
	const items = buildInspectorSettings(DEFAULT_TOOL_DISPLAY_CONFIG, {
		hasMcpTooling: true,
		hasRtkOptimizer: true,
	});
	const ids = new Set(items.map((item) => item.id));
	for (const expected of [
		"enabled",
		"preset",
		"toolCallLayout",
		"registerToolOverrides.read",
		"registerToolOverrides.bash",
		"thinkingLabel",
		"enableNativeUserMessageBox",
		"customToolOverridesInfo",
		"readOutputMode",
		"searchOutputMode",
		"mcpOutputMode",
		"codemodeOutputMode",
		"bashOutputMode",
		"previewLines",
		"expandedPreviewMaxLines",
		"bashCollapsedLines",
		"bashCommandCollapsedLines",
		"bashCommandMaxChars",
		"diffViewMode",
		"diffIndicatorMode",
		"diffSplitMinWidth",
		"diffCollapsedLines",
		"diffWordWrap",
		"allowExternalDiffPreviews",
		"bashIntentMode",
		"bashIntentShowCommand",
		"showTruncationHints",
		"showRtkCompactionHints",
		"strictAnsiSanitization",
		"debug",
		"projectConfig",
		"aggregateFoldMessages",
		"aggregateShowDiffs",
		"aggregateReceipt.duration",
		"aggregateReceipt.tokens",
		"aggregateReceipt.cacheReads",
		"aggregateReceipt.localTime",
		"advanced.userConfigPath",
		"advanced.projectConfigPath",
		"about.version",
		"about.piVersion",
		"about.resolver",
		"about.claims",
		"about.configPath",
		"about.doctor",
	]) {
		assert.ok(ids.has(expected), `missing accessible setting ${expected}`);
	}
	const tabsUsed = new Set(items.map((item) => item.tab));
	for (const tab of TOOL_DISPLAY_MODAL_TABS) {
		assert.ok(tabsUsed.has(tab), `tab ${tab} has no settings`);
	}
	for (const item of items) {
		assert.ok(TOOL_DISPLAY_MODAL_TABS.includes(item.tab as (typeof TOOL_DISPLAY_MODAL_TABS)[number]));
	}
});

test("toolCallLayout normalizes invalid values to individual", () => {
	assert.equal(normalizeToolDisplayConfig({ toolCallLayout: "aggregate" }).toolCallLayout, "aggregate");
	assert.equal(normalizeToolDisplayConfig({ toolCallLayout: "weird" }).toolCallLayout, "individual");
});

test("aggregate settings normalize with defaults and nested receipt overrides", () => {
	const defaults = normalizeToolDisplayConfig({});
	assert.equal(defaults.aggregateFoldMessages, false);
	assert.equal(defaults.aggregateShowDiffs, true);
	assert.deepEqual(defaults.aggregateReceipt, {
		duration: true,
		tokens: true,
		cacheReads: true,
		localTime: true,
	});
	const custom = normalizeToolDisplayConfig({
		aggregateFoldMessages: true,
		aggregateShowDiffs: false,
		aggregateReceipt: { tokens: false, localTime: false },
	});
	assert.equal(custom.aggregateFoldMessages, true);
	assert.equal(custom.aggregateShowDiffs, false);
	assert.deepEqual(custom.aggregateReceipt, {
		duration: true,
		tokens: false,
		cacheReads: true,
		localTime: false,
	});
});

test("live preview reflects effective output modes and layout", () => {
	const preview = buildLivePreview({
		...DEFAULT_TOOL_DISPLAY_CONFIG,
		readOutputMode: "preview",
		bashOutputMode: "summary",
		toolCallLayout: "aggregate",
	}).join("\n");
	assert.match(preview, /preview · first 8 lines/);
	assert.match(preview, /summary/);
	assert.match(preview, /aggregate · ledger/);
});

test("inspectTool explains decisions across resolver branches", () => {
	const config = DEFAULT_TOOL_DISPLAY_CONFIG;
	assert.match(
		inspectTool({ config, toolName: "read" }).join("\n"),
		/resolved by: built-in claim[\s\S]*readOutputMode=hidden/,
	);
	assert.match(
		inspectTool({ config, toolName: "read", externalOwner: "other" }).join("\n"),
		/resolved by: next\(\) — built-in claimed by another extension \(other\)/,
	);
	assert.match(
		inspectTool({ config, toolName: "custom_tool", adapter: { toolName: "custom_tool", kind: "search", searchUnit: "hit" } }).join("\n"),
		/resolved by: adapter \(kind=search\)[\s\S]*searchUnit=hit/,
	);
	assert.match(
		inspectTool({ config, toolName: "codemode" }).join("\n"),
		/resolved by: codemode[\s\S]*codemodeOutputMode=calls/,
	);
	assert.match(
		inspectTool({ config, toolName: "mcp__srv__tool", toolMeta: { registered: true, isMcp: true } }).join("\n"),
		/resolved by: MCP heuristic[\s\S]*mcpOutputMode=hidden/,
	);
	assert.match(
		inspectTool({ config, toolName: "unknown_tool", toolMeta: { registered: true, isMcp: false } }).join("\n"),
		/resolved by: next\(\) — no claim/,
	);
});
