import assert from "node:assert/strict";
import test from "node:test";
import { registerToolDisplayOverrides } from "../src/tool-overrides.ts";
import { applySetting } from "../src/config-modal.ts";
import { normalizeToolDisplayConfig } from "../src/config-store.ts";
import { DEFAULT_TOOL_DISPLAY_CONFIG, type ToolDisplayConfig } from "../src/types.ts";

type ResolverFn = (toolName: string, next: () => unknown) => unknown;

const THEME = {
	fg: (_color: string, text: string) => text,
	bold: (text: string) => text,
};

function bashCallRenderers(overrides: Partial<ToolDisplayConfig> = {}) {
	const resolvers: ResolverFn[] = [];
	const api = {
		on(_event: string, _handler: (...args: unknown[]) => unknown): void {},
		registerToolRenderer(resolver: ResolverFn): void {
			resolvers.push(resolver);
		},
	} as unknown as Parameters<typeof registerToolDisplayOverrides>[0];
	const config = { ...DEFAULT_TOOL_DISPLAY_CONFIG, ...overrides };
	registerToolDisplayOverrides(api, () => config);
	return resolvers[0]("bash", () => undefined) as {
		renderCall: (args: unknown, theme: unknown, context: unknown) => { render(width: number): readonly string[] };
	};
}

function renderCallLines(command: string, config: Partial<ToolDisplayConfig>, expanded = false, width = 120): string[] {
	const renderers = bashCallRenderers(config);
	const component = renderers.renderCall(
		{ command },
		THEME,
		{ executionStarted: false, isPartial: false, expanded, argsComplete: true },
	);
	return component.render(width).map((line) => line.trimEnd());
}

test("bash command respects bashCommandCollapsedLines and reports the hidden row count", () => {
	const command = "echo one\necho two\necho three\necho four\necho five";
	const lines = renderCallLines(command, { bashCommandCollapsedLines: 3 }, false);
	assert.equal(lines.length, 4);
	assert.match(lines.join("\n"), /… \+2 lines/);
});

test("bash command Ctrl+O expansion shows every line", () => {
	const command = "echo one\necho two\necho three\necho four\necho five";
	const lines = renderCallLines(command, { bashCommandCollapsedLines: 3 }, true);
	assert.equal(lines.length, 5);
	assert.equal(lines.join("\n").includes("… +"), false);
});

test("bashCommandCollapsedLines 0 disables the row cap", () => {
	const command = "echo one\necho two\necho three\necho four\necho five";
	const lines = renderCallLines(command, { bashCommandCollapsedLines: 0 }, false);
	assert.equal(lines.length, 5);
});

test("bashCommandCollapsedLines 1 keeps one command row plus overflow", () => {
	const lines = renderCallLines("echo one\necho two\necho three", { bashCommandCollapsedLines: 1 }, false);
	assert.equal(lines.length, 2);
	assert.match(lines[1], /… \+2 lines/);
});

test("bashCommandCollapsedLines normalizes to 0..80 with default 3", () => {
	assert.equal(normalizeToolDisplayConfig({}).bashCommandCollapsedLines, 3);
	assert.equal(normalizeToolDisplayConfig({ bashCommandCollapsedLines: -5 }).bashCommandCollapsedLines, 0);
	assert.equal(normalizeToolDisplayConfig({ bashCommandCollapsedLines: 999 }).bashCommandCollapsedLines, 80);
	assert.equal(
		applySetting(DEFAULT_TOOL_DISPLAY_CONFIG, "bashCommandCollapsedLines", "0").bashCommandCollapsedLines,
		0,
	);
});
