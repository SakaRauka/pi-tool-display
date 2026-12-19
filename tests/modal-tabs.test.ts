import assert from "node:assert/strict";
import test from "node:test";
import type { ExtensionCommandContext, Theme } from "@earendil-works/pi-coding-agent";
import {
	openSettingsModal,
	TOOL_DISPLAY_MODAL_TABS,
} from "../src/config-modal.ts";
import { SplitPaneInspectorModal, type InspectorSettingItem } from "../src/settings-inspector-modal.ts";
import { DEFAULT_TOOL_DISPLAY_CONFIG, type ToolDisplayConfig } from "../src/types.ts";

const passThroughTheme = {
	fg: (_color: string, text: string): string => text,
	bold: (text: string): string => text,
} as Theme;

const items: InspectorSettingItem[] = [
	{
		id: "enabled",
		label: "Tool display",
		currentValue: "on",
		values: ["on", "off"],
		inspectorTitle: "Tool Display",
		inspectorSummary: ["Master switch."],
		tab: "Overview",
	},
	{
		id: "thinkingLabel",
		label: "Thinking label",
		currentValue: "off",
		values: ["on", "off"],
		inspectorTitle: "Thinking Label",
		inspectorSummary: ["Render-time thinking label."],
		tab: "Tools",
	},
];

function makeTabbedModal(callbacks: {
	onChange?: (id: string, value: string) => void;
	onPresetCycle?: () => void;
	onResetSection?: (tab: string) => void;
	onSave?: () => void;
} = {}): SplitPaneInspectorModal {
	return new SplitPaneInspectorModal(
		{
			getSettings: () => items,
			onChange: callbacks.onChange ?? (() => {}),
			onClose: () => {},
			tabs: ["Overview", "Tools"],
			getLivePreview: () => ["▸ Read src/app.ts ✓ 8ms", "layout=individual"],
			onPresetCycle: callbacks.onPresetCycle,
			onResetSection: callbacks.onResetSection,
			onSave: callbacks.onSave,
		},
		passThroughTheme,
	);
}

test("tab bar renders and Tab/Shift+Tab switch visible settings", () => {
	const modal = makeTabbedModal();
	const overview = modal.render(80).join("\n");
	assert.match(overview, /Overview/);
	assert.match(overview, /Tools/);
	assert.match(overview, /Tool Display/);
	assert.match(overview, /Preview:/);
	assert.match(overview, /▸ Read src\/app\.ts/);
	assert.equal(overview.includes("Thinking Label"), false);

	modal.handleInput("\t");
	const tools = modal.render(80).join("\n");
	assert.match(tools, /Thinking Label/);
	assert.match(tools, /\[ Thinking Label \]/);
	assert.equal(tools.includes("[ Tool Display ]"), false);

	modal.handleInput("\x1b[Z");
	const back = modal.render(80).join("\n");
	assert.match(back, /\[ Tool Display \]/);
});

test("left and right arrows change the selected value", () => {
	const changes: Array<{ id: string; value: string }> = [];
	const original = items[0].currentValue;
	const modal = makeTabbedModal({
		onChange: (id, value) => {
			changes.push({ id, value });
			if (id === "enabled") {
				items[0].currentValue = value;
			}
		},
	});
	try {
		modal.handleInput("\x1b[C");
		assert.deepEqual(changes[0], { id: "enabled", value: "off" });
		modal.handleInput("\x1b[D");
		assert.deepEqual(changes[1], { id: "enabled", value: "on" });
	} finally {
		items[0].currentValue = original;
	}
});

test("p, r, s and ? shortcuts trigger callbacks and help", () => {
	let preset = 0;
	let resetTab = "";
	let saved = 0;
	const modal = makeTabbedModal({
		onPresetCycle: () => {
			preset += 1;
		},
		onResetSection: (tab) => {
			resetTab = tab;
		},
		onSave: () => {
			saved += 1;
		},
	});
	modal.handleInput("p");
	modal.handleInput("r");
	modal.handleInput("s");
	assert.equal(preset, 1);
	assert.equal(resetTab, "Overview");
	assert.equal(saved, 1);

	modal.handleInput("?");
	const help = modal.render(80).join("\n");
	assert.match(help, /\[ Help \]/);
	assert.match(help, /switch tabs/);
	modal.handleInput("?");
	assert.equal(modal.render(80).join("\n").includes("[ Help ]"), false);
});

test("openSettingsModal renders a complete modal within 80x24", async () => {
	const previousColumns = process.stdout.columns;
	const previousRows = process.stdout.rows;
	Object.defineProperty(process.stdout, "columns", { value: 80, configurable: true });
	Object.defineProperty(process.stdout, "rows", { value: 24, configurable: true });

	let config: ToolDisplayConfig = {
		...DEFAULT_TOOL_DISPLAY_CONFIG,
		registerToolOverrides: { ...DEFAULT_TOOL_DISPLAY_CONFIG.registerToolOverrides },
	};
	const notifications: string[] = [];
	const ctx = {
		hasUI: true,
		ui: {
			notify: (message: string) => notifications.push(message),
			custom: async (factory: (tui: unknown, theme: Theme, keybindings: unknown, done: () => void) => unknown) => {
				const tui = { requestRender: () => {} };
				const component = factory(tui, passThroughTheme, {}, () => {}) as {
					render(width: number): string[];
					handleInput(data: string): void;
				};
				const first = component.render(80);
				assert.ok(first.length <= 24, `modal must fit 80x24, got ${first.length} lines`);
				const joined = first.join("\n");
				for (const tab of TOOL_DISPLAY_MODAL_TABS) {
					assert.ok(joined.includes(tab), `missing tab ${tab}`);
				}
				assert.match(joined, /Preview:/);
				assert.match(joined, /▸ Read src\/app\.ts/);

				component.handleInput("\t");
				const tools = component.render(80).join("\n");
				assert.match(tools, /Claim read Tool/);

				component.handleInput("p");
				component.handleInput("r");
				component.handleInput("s");
				component.handleInput("?");
				assert.match(component.render(80).join("\n"), /\[ Help \]/);
			},
		},
	} as unknown as ExtensionCommandContext;
	const controller = {
		getConfig: () => config,
		setConfig: (next: ToolDisplayConfig) => {
			config = next;
		},
		getCapabilities: () => ({ hasMcpTooling: true, hasRtkOptimizer: true }),
	};

	try {
		await openSettingsModal(ctx, controller);
	} finally {
		Object.defineProperty(process.stdout, "columns", { value: previousColumns, configurable: true });
		Object.defineProperty(process.stdout, "rows", { value: previousRows, configurable: true });
	}
});
