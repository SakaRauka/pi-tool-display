import assert from "node:assert/strict";
import test from "node:test";
import { registerThinkingLabeling } from "../src/thinking-label.ts";

type CapturedHandler = (event: unknown, ctx?: unknown) => Promise<void> | void;

function captureThinkingLabelHandlers(): Map<string, CapturedHandler> {
	const handlers = new Map<string, CapturedHandler>();
	registerThinkingLabeling(
		{
			on(eventName: string, handler: CapturedHandler): void {
				handlers.set(eventName, handler);
			},
			registerMarkdownTransformer(): void {},
		} as never,
		() => ({ thinkingLabel: true }),
	);
	return handlers;
}

test("signed thinking blocks are preserved unchanged in context", async () => {
	const handlers = captureThinkingLabelHandlers();
	const signedBlock = {
		type: "thinking",
		thinking: "internal reasoning",
		signature: "sig-abc123",
	};
	const event = {
		messages: [
			{
				role: "assistant",
				content: [signedBlock, { type: "text", text: "answer" }],
			},
		],
	};
	const before = JSON.stringify(event);

	await handlers.get("context")?.(event, {});

	assert.equal(JSON.stringify(event), before);
	assert.equal(event.messages[0].content[0], signedBlock);
});

test("legacy label cleanup on a signed block preserves its signature field", async () => {
	const handlers = captureThinkingLabelHandlers();
	const signedBlock = {
		type: "thinking",
		thinking: "Thinking: internal reasoning",
		signature: "sig-keep-me",
	};
	const event = {
		messages: [
			{
				role: "assistant",
				content: [signedBlock],
			},
		],
	};

	await handlers.get("context")?.(event, {});

	assert.deepEqual(event.messages[0].content[0], {
		type: "thinking",
		thinking: "internal reasoning",
		signature: "sig-keep-me",
	});
});

test("no message mutation handlers are registered for render-time thinking labels", () => {
	const handlers = captureThinkingLabelHandlers();
	assert.equal(handlers.has("message_update"), false);
	assert.equal(handlers.has("message_end"), false);
});
