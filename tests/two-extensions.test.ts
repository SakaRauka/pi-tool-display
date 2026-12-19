import assert from "node:assert/strict";
import test from "node:test";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import toolDisplayExtension from "../src/index.ts";
import { saveToolDisplayConfig } from "../src/config-store.ts";
import { normalizeToolDisplayConfig } from "../src/config-store.ts";

type ResolverFn = (toolName: string, next: () => unknown) => unknown;

const THEME = {
	fg: (_color: string, text: string) => text,
	bold: (text: string) => text,
	bg: (_color: string, text: string) => text,
};

function createSharedHarness() {
	const sharedTools: Array<Record<string, unknown>> = [];
	const firstResolvers: ResolverFn[] = [];
	const secondResolvers: ResolverFn[] = [];
	const firstApi = {
		on(): void {},
		registerCommand(): void {},
		registerToolRenderer(resolver: ResolverFn): void {
			firstResolvers.push(resolver);
		},
		getAllTools: () => sharedTools,
		getCommands: () => [],
	} as unknown as ExtensionAPI;
	const secondApi = {
		on(): void {},
		registerCommand(): void {},
		registerTool(tool: Record<string, unknown>): void {
			sharedTools.push(tool);
		},
		registerToolRenderer(resolver: ResolverFn): void {
			secondResolvers.push(resolver);
		},
		getAllTools: () => sharedTools,
		getCommands: () => [],
	} as unknown as ExtensionAPI & { registerTool(tool: Record<string, unknown>): void };
	return { sharedTools, firstResolvers, secondResolvers, firstApi, secondApi };
}

function renderText(component: unknown, width = 200): string {
	return (component as { render(width: number): readonly string[] })
		.render(width)
		.map((line) => line.replace(/\x1b\[[0-9;]*m/g, "").trimEnd())
		.join("\n");
}

test("tools registered by a second ExtensionAPI render through the resolver chain", () => {
	saveToolDisplayConfig(
		normalizeToolDisplayConfig({
			mcpOutputMode: "summary",
			customToolOverrides: {
				custom_ext_tool: { enabled: true, kind: "generic", outputMode: "summary" },
			},
		}),
	);
	const { firstResolvers, secondResolvers, firstApi, secondApi } = createSharedHarness();
	toolDisplayExtension(firstApi);
	assert.ok(firstResolvers.length > 0, "extension must register a tool renderer resolver");

	const customTool: Record<string, unknown> = {
		name: "custom_ext_tool",
		label: "Custom External",
		description: "Custom tool registered by another extension",
		parameters: {},
	};
	const mcpTool: Record<string, unknown> = {
		name: "mcp__remote__lookup",
		label: "MCP remote lookup",
		description: "Remote lookup",
		parameters: {},
	};
	secondApi.registerTool(customTool);
	secondApi.registerTool(mcpTool);
	secondResolvers.push((_toolName, next) => next());

	const resolve = (toolName: string) => {
		const next = () => {
			for (const resolver of secondResolvers) {
				const result = resolver(toolName, () => undefined);
				if (result !== undefined) {
					return result;
				}
			}
			return undefined;
		};
		return firstResolvers[0](toolName, next) as
			| {
					renderCall?: (args: unknown, theme: unknown, context?: unknown) => unknown;
					renderResult?: (result: unknown, options: unknown, theme: unknown, context?: unknown) => unknown;
			  }
			| undefined;
	};

	const customRenderers = resolve("custom_ext_tool");
	assert.ok(customRenderers?.renderCall, "custom tool renderers resolved");
	assert.ok(customRenderers?.renderResult, "custom tool result renderer resolved");
	assert.match(renderText(customRenderers.renderCall({ query: "hello" }, THEME)), /custom_ext_tool/);
	assert.match(
		renderText(
			customRenderers.renderResult(
				{ content: [{ type: "text", text: "two\nlines" }], details: {} },
				{ expanded: false, isPartial: false },
				THEME,
			),
		),
		/2 lines returned/,
	);
	assert.equal("renderCall" in customTool, false);
	assert.equal("renderResult" in customTool, false);

	const mcpRenderers = resolve("mcp__remote__lookup");
	assert.ok(mcpRenderers?.renderCall, "MCP tool renderers resolved");
	assert.match(
		renderText(mcpRenderers.renderCall({ tool: "lookup", server: "remote" }, THEME)),
		/MCP.*remote lookup/,
	);
	assert.match(
		renderText(
			mcpRenderers.renderResult(
				{ content: [{ type: "text", text: "hit" }], details: {} },
				{ expanded: false, isPartial: false },
				THEME,
			),
		),
		/1 line returned/,
	);
	assert.equal("renderCall" in mcpTool, false);

	const sentinel = { renderCall: () => null };
	assert.equal(firstResolvers[0]("unclaimed_other_tool", () => sentinel), sentinel);
});
