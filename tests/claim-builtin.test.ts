import assert from "node:assert/strict";
import test from "node:test";
import { claimBuiltInToolDisplay } from "../tool-display-api-consumer.js";
import { registerToolDisplayOverrides } from "../src/tool-overrides.ts";
import { DEFAULT_TOOL_DISPLAY_CONFIG } from "../src/types.ts";

type ResolverFn = (toolName: string, next: () => unknown) => unknown;

test("claimBuiltInToolDisplay makes the resolver defer a claimed built-in to next()", () => {
	const resolvers: ResolverFn[] = [];
	const api = {
		on(_event: string, _handler: (...args: unknown[]) => unknown): void {},
		registerToolRenderer(resolver: ResolverFn): void {
			resolvers.push(resolver);
		},
	} as unknown as Parameters<typeof registerToolDisplayOverrides>[0];
	registerToolDisplayOverrides(api, () => DEFAULT_TOOL_DISPLAY_CONFIG);

	claimBuiltInToolDisplay("read", "another-extension");
	const sentinel = { renderCall: () => null };
	const result = resolvers[0]("read", () => sentinel);

	assert.equal(result, sentinel, "claimed built-in must defer to the next renderer resolver");
});

test("unclaimed built-ins still resolve through our renderer", () => {
	const resolvers: ResolverFn[] = [];
	const api = {
		on(_event: string, _handler: (...args: unknown[]) => unknown): void {},
		registerToolRenderer(resolver: ResolverFn): void {
			resolvers.push(resolver);
		},
	} as unknown as Parameters<typeof registerToolDisplayOverrides>[0];
	registerToolDisplayOverrides(api, () => DEFAULT_TOOL_DISPLAY_CONFIG);

	const sentinel = { renderCall: () => null };
	const result = resolvers[0]("ls", () => sentinel);

	assert.notEqual(result, sentinel);
	assert.equal(typeof (result as { renderCall?: unknown }).renderCall, "function");
});
