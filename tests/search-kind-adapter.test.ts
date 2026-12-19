import assert from "node:assert/strict";
import test from "node:test";
import { registerToolDisplayOverrides } from "../src/tool-overrides.ts";
import { DEFAULT_TOOL_DISPLAY_CONFIG, type ToolDisplayConfig } from "../src/types.ts";

type ResolverFn = (toolName: string, next: () => unknown) => unknown;

const MARKER_THEME = {
	fg: (color: string, text: string) => `<${color}>${text}</${color}>`,
	bold: (text: string) => `<b>${text}</b>`,
};

function setup(overrides: Partial<ToolDisplayConfig> = {}) {
	const resolvers: ResolverFn[] = [];
	const api = {
		on(_event: string, _handler: (...args: unknown[]) => unknown): void {},
		registerToolRenderer(resolver: ResolverFn): void {
			resolvers.push(resolver);
		},
	} as unknown as Parameters<typeof registerToolDisplayOverrides>[0];
	const config = { ...DEFAULT_TOOL_DISPLAY_CONFIG, ...overrides };
	registerToolDisplayOverrides(api, () => config);
	return {
		resolve: (name: string, next: () => unknown = () => undefined) => resolvers[0](name, next),
	};
}

function renderText(component: unknown, width = 200): string {
	const lines = (component as { render(width: number): readonly string[] }).render(width);
	return lines.map((line) => line.trimEnd()).join("\n");
}

test("adapter kind search renders search call and count result", () => {
	const { resolve } = setup({ searchOutputMode: "count" });
	const globalApi = (globalThis as Record<symbol, { registerAdapter: (adapter: unknown) => string }>)[
		Symbol.for("pi-tool-display.api.v1")
	];
	globalApi.registerAdapter({ toolName: "custom_search", kind: "search", searchUnit: "hit" });

	const renderers = resolve("custom_search") as {
		renderCall: (args: unknown, theme: unknown) => unknown;
		renderResult: (result: unknown, options: unknown, theme: unknown) => unknown;
	};
	const callText = renderText(renderers.renderCall({ pattern: "needle", path: "src", glob: "*.ts", limit: 5 }, MARKER_THEME));
	assert.match(callText, /<text><b>\/needle\/<\/b><\/text>/);
	assert.match(callText, /in src \(\*\.ts\) limit 5/);

	const resultText = renderText(
		renderers.renderResult(
			{ content: [{ type: "text", text: "a\nb" }], details: {} },
			{ expanded: false, isPartial: false },
			MARKER_THEME,
		),
	);
	assert.match(resultText, /2 hits returned/);
});

test("built-in call targets are bold", () => {
	const { resolve } = setup();
	const read = resolve("read") as { renderCall: (args: unknown, theme: unknown) => unknown };
	assert.match(renderText(read.renderCall({ path: "src/a.ts", offset: 1, limit: 10 }, MARKER_THEME)), /<text><b>src\/a\.ts<\/b><\/text>/);

	const edit = resolve("edit") as { renderCall: (args: unknown, theme: unknown) => unknown };
	assert.match(renderText(edit.renderCall({ path: "src/a.ts", edits: [] }, MARKER_THEME)), /<text><b>src\/a\.ts<\/b><\/text>/);

	const write = resolve("write") as { renderCall: (args: unknown, theme: unknown) => unknown };
	assert.match(renderText(write.renderCall({ path: "src/b.ts", content: "hello" }, MARKER_THEME)), /<text><b>src\/b\.ts<\/b><\/text>/);

	const grep = resolve("grep") as { renderCall: (args: unknown, theme: unknown) => unknown };
	assert.match(renderText(grep.renderCall({ pattern: "needle", path: "src" }, MARKER_THEME)), /<text><b>\/needle\/<\/b><\/text>/);
});
