import assert from "node:assert/strict";
import test from "node:test";
import {
	AssistantMessageComponent,
	ToolExecutionComponent,
	initTheme,
} from "@earendil-works/pi-coding-agent";
import { Text } from "@earendil-works/pi-tui";
import { registerAggregateDisplay } from "../src/aggregate/transcript-layout.ts";
import { DEFAULT_TOOL_DISPLAY_CONFIG, type ToolDisplayConfig } from "../src/types.ts";

initTheme("dark", false);

const NO_ANSI = /\x1b\[[0-9;]*m/g;

const PASS_THEME = {
	fg: (_color: string, text: string): string => text,
	bold: (text: string): string => text,
	bg: (_color: string, text: string): string => text,
};

function stripAnsi(text: string): string {
	return text.replace(NO_ANSI, "");
}

function createPiStub() {
	const handlers = new Map<string, Array<(...args: unknown[]) => unknown>>();
	return {
		on(eventName: string, handler: (...args: unknown[]) => unknown): void {
			const existing = handlers.get(eventName) ?? [];
			existing.push(handler);
			handlers.set(eventName, existing);
		},
		emit(eventName: string, ...args: unknown[]): void {
			for (const handler of handlers.get(eventName) ?? []) {
				handler(...args);
			}
		},
	};
}

function createUi(expanded: () => boolean) {
	return {
		theme: PASS_THEME,
		requestRender(): void {},
		getToolsExpanded: expanded,
	} as never;
}

function createRenderers(name: string, label: string) {
	return {
		name,
		label,
		description: "",
		renderShell: "default" as const,
		renderCall: () => new Text(`${label}-call`, 0, 0),
		renderResult: () => new Text(`${label}-result`, 0, 0),
	};
}

function createToolRow(
	toolName: string,
	callId: string,
	args: Record<string, unknown>,
	ui: unknown,
	result?: { content: unknown[]; details?: unknown; isError?: boolean },
): ToolExecutionComponent {
	const row = new ToolExecutionComponent(
		toolName,
		callId,
		args,
		{},
		createRenderers(toolName, toolName) as never,
		ui as never,
		process.cwd(),
	);
	(row as unknown as { setArgsComplete(): void }).setArgsComplete();
	if (result) {
		row.updateResult(
			{
				content: result.content as never,
				details: result.details,
				isError: result.isError === true,
			},
			false,
		);
	}
	return row;
}

function assistantMessage(timestamp: number, calls: Array<[string, string, Record<string, unknown>]>, usage: Record<string, number> = {}) {
	return {
		role: "assistant",
		timestamp,
		content: calls.map(([id, name, argumentsValue]) => ({
			type: "toolCall",
			id,
			name,
			arguments: argumentsValue,
		})),
		usage: { input: 1000, output: 300, cacheWrite: 200, cacheRead: 50, ...usage },
		durationMs: 500,
		stopReason: "toolUse",
	};
}

function toolResult(toolCallId: string, timestamp: number, isError = false, text = "ok") {
	return {
		role: "toolResult",
		toolCallId,
		timestamp,
		isError,
		content: [{ type: "text", text }],
		details: {},
	};
}

function makeConfig(overrides: Partial<ToolDisplayConfig> = {}): ToolDisplayConfig {
	return {
		...DEFAULT_TOOL_DISPLAY_CONFIG,
		toolCallLayout: "aggregate",
		registerToolOverrides: { ...DEFAULT_TOOL_DISPLAY_CONFIG.registerToolOverrides },
		aggregateReceipt: { ...DEFAULT_TOOL_DISPLAY_CONFIG.aggregateReceipt },
		...overrides,
	};
}

test("aggregate display falls back when Pi row classes are unavailable", () => {
	const warnings: string[] = [];
	const pi = createPiStub();
	const controller = registerAggregateDisplay(pi, () => makeConfig(), {
		ToolExecutionComponent: undefined,
		AssistantMessageComponent: undefined,
		onUnavailable: (message) => warnings.push(message),
	});
	controller.sync();
	assert.equal(controller.isPatched(), false);
	assert.equal(warnings.length, 1);
	assert.match(warnings[0] ?? "", /fallback to individual/i);

	const missingRender: string[] = [];
	class Empty {}
	const controller2 = registerAggregateDisplay(createPiStub(), () => makeConfig(), {
		ToolExecutionComponent: Empty,
		AssistantMessageComponent: Empty,
		onUnavailable: (message) => missingRender.push(message),
	});
	controller2.sync();
	assert.equal(controller2.isPatched(), false);
	assert.equal(missingRender.length, 1);
});

test("aggregate patch installs only for aggregate layout and restores on sync and dispose", () => {
	const pi = createPiStub();
	const originalToolRender = ToolExecutionComponent.prototype.render;
	const originalAssistantRender = AssistantMessageComponent.prototype.render;
	let config = makeConfig();
	const controller = registerAggregateDisplay(pi, () => config, {
		ToolExecutionComponent,
		AssistantMessageComponent,
	});
	try {
		assert.equal(controller.isPatched(), true);
		assert.notEqual(ToolExecutionComponent.prototype.render, originalToolRender);
		assert.notEqual(AssistantMessageComponent.prototype.render, originalAssistantRender);

		config = makeConfig({ toolCallLayout: "individual" });
		controller.sync();
		assert.equal(controller.isPatched(), false);
		assert.equal(ToolExecutionComponent.prototype.render, originalToolRender);
		assert.equal(AssistantMessageComponent.prototype.render, originalAssistantRender);

		config = makeConfig();
		controller.sync();
		assert.equal(controller.isPatched(), true);
	} finally {
		controller.dispose();
	}
	assert.equal(controller.isPatched(), false);
	assert.equal(ToolExecutionComponent.prototype.render, originalToolRender);
	assert.equal(AssistantMessageComponent.prototype.render, originalAssistantRender);
});

test("aggregate layout renders a ledger, diffs, receipt and Ctrl+O expansion", () => {
	let expanded = false;
	const ui = createUi(() => expanded);
	const pi = createPiStub();
	let config = makeConfig();
	const controller = registerAggregateDisplay(pi, () => config, {
		ToolExecutionComponent,
		AssistantMessageComponent,
	});
	const entries = [
		{ type: "message", message: { role: "user", timestamp: 1000 } },
		{
			type: "message",
			message: assistantMessage(2000, [
				["c1", "read", { path: "notes.md" }],
				["c2", "edit", { path: "todo.md" }],
			]),
		},
		{ type: "message", message: toolResult("c1", 3000) },
		{ type: "message", message: toolResult("c2", 3200) },
		{
			type: "message",
			message: assistantMessage(5000, [["c3", "bash", { command: "npm test" }]], {
				input: 500,
				output: 100,
				cacheWrite: 0,
				cacheRead: 10,
			}),
		},
		{ type: "message", message: toolResult("c3", 6000, true, "failed") },
	];
	const ctx = {
		ui,
		sessionManager: { getBranch: () => entries },
		isIdle: () => true,
	};

	try {
		pi.emit("session_start", {}, ctx);
		const c1 = createToolRow("read", "c1", { path: "notes.md" }, ui, { content: [], details: {} });
		const c2 = createToolRow("edit", "c2", { path: "todo.md" }, ui, { content: [], details: {} });
		const c3 = createToolRow("bash", "c3", { command: "npm test" }, ui, { content: [{ type: "text", text: "failed" }], details: {}, isError: true });

		assert.equal(stripAnsi(c1.render(120).join("\n")).trim(), "");
		const editOutput = stripAnsi(c2.render(120).join("\n"));
		assert.match(editOutput, /edit-result/);
		assert.equal(editOutput.includes("Tools"), false);

		const ledgerOutput = stripAnsi(c3.render(120).join("\n"));
		assert.equal(ledgerOutput.includes("bash-result"), false);
		assert.match(ledgerOutput, /Tools/);
		assert.match(ledgerOutput, /\(3 calls · 2 turns\)/);
		assert.match(ledgerOutput, /read ×1/);
		assert.match(ledgerOutput, /edit ×1/);
		assert.match(ledgerOutput, /bash ×1/);
		assert.match(ledgerOutput, /1 failed/);
		assert.match(ledgerOutput, /took 5s/);
		assert.match(ledgerOutput, /tok ↑1\.7k ↓400/);
		assert.match(ledgerOutput, /cache read 60/);
		assert.match(ledgerOutput, /at \d{4}-\d{2}-\d{2} /);

		config = makeConfig({ aggregateShowDiffs: false });
		assert.equal(stripAnsi(c2.render(120).join("\n")).trim(), "");
		assert.match(stripAnsi(c3.render(120).join("\n")), /Tools/);

		config = makeConfig({ aggregateReceipt: { duration: false, tokens: false, cacheReads: false, localTime: false } });
		const headerOnly = stripAnsi(c3.render(120).join("\n"));
		assert.match(headerOnly, /Tools/);
		assert.equal(headerOnly.includes("took "), false);
		assert.equal(headerOnly.includes("tok "), false);

		config = makeConfig();
		expanded = true;
		const expandedC1 = stripAnsi(c1.render(120).join("\n"));
		assert.match(expandedC1, /read-call/);
		assert.match(expandedC1, /read-result/);
		const expandedC3 = stripAnsi(c3.render(120).join("\n"));
		assert.equal(expandedC3.includes("Tools"), false);
	} finally {
		controller.dispose();
	}
});

test("aggregate fold messages hides tool-calling assistant messages until expanded", () => {
	let expanded = false;
	const ui = createUi(() => expanded);
	const pi = createPiStub();
	let config = makeConfig({ aggregateFoldMessages: true });
	const controller = registerAggregateDisplay(pi, () => config, {
		ToolExecutionComponent,
		AssistantMessageComponent,
	});
	const entries = [
		{ type: "message", message: { role: "user", timestamp: 1000 } },
		{ type: "message", message: assistantMessage(2000, [["c1", "read", { path: "a" }]]) },
		{ type: "message", message: toolResult("c1", 3000) },
	];
	try {
		pi.emit("session_start", {}, {
			ui,
			sessionManager: { getBranch: () => entries },
			isIdle: () => true,
		});
		const message = {
			role: "assistant",
			timestamp: 2000,
			content: [
				{ type: "text", text: "Checking the workspace first." },
				{ type: "toolCall", id: "c1", name: "read", arguments: { path: "a" } },
			],
			usage: { input: 10, output: 5, cacheRead: 0, cacheWrite: 0 },
			stopReason: "toolUse",
		};
		const assistant = new AssistantMessageComponent(
			message as never,
			false,
			undefined,
			"Thinking",
			0,
			[],
			"m1",
			"2000",
		);
		assert.equal(stripAnsi(assistant.render(80).join("\n")).trim(), "");

		config = makeConfig({ aggregateFoldMessages: false });
		assert.match(stripAnsi(assistant.render(80).join("\n")), /Checking the workspace first/);

		config = makeConfig({ aggregateFoldMessages: true });
		expanded = true;
		assert.match(stripAnsi(assistant.render(80).join("\n")), /Checking the workspace first/);
	} finally {
		controller.dispose();
	}
});

test("aggregate layout renders nested code-cell diffs through the diff definition lookup", () => {
	const ui = createUi(() => false);
	const pi = createPiStub();
	const config = makeConfig();
	const nestedDefinition = {
		renderCall: () => new Text("nested-call", 0, 0),
		renderResult: () => new Text("NESTED-DIFF +2 -1", 0, 0),
	};
	const controller = registerAggregateDisplay(pi, () => config, {
		ToolExecutionComponent,
		AssistantMessageComponent,
		diffToolDefinition: (toolName) => (toolName === "edit" ? (nestedDefinition as never) : undefined),
	});
	const entries = [
		{ type: "message", message: { role: "user", timestamp: 1000 } },
		{ type: "message", message: assistantMessage(2000, [["e1", "exec", { path: "todo.md" }]]) },
		{ type: "message", message: toolResult("e1", 3000) },
	];
	try {
		pi.emit("session_start", {}, {
			ui,
			sessionManager: { getBranch: () => entries },
			isIdle: () => true,
		});
		const row = createToolRow("exec", "e1", { path: "todo.md" }, ui, {
			content: [{ type: "text", text: "Edited in a cell." }],
			details: {
				codeMode: true,
				status: "result",
				traces: [
					{
						id: "cell-e1:1",
						name: "edit",
						status: "done",
						input: { path: "todo.md", edits: [{ oldText: "a", newText: "b" }] },
						nativeCallIds: ["e1/1"],
						result: { content: [{ type: "text", text: "edited" }], details: { diff: "+2 -1" } },
					},
				],
			},
		});
		const output = stripAnsi(row.render(120).join("\n"));
		assert.match(output, /NESTED-DIFF \+2 -1/);
		assert.match(output, /Tools/);
	} finally {
		controller.dispose();
	}
});
