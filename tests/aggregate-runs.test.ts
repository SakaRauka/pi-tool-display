import assert from "node:assert/strict";
import test from "node:test";
import { RunLedger } from "../src/aggregate/runs.ts";

function assistant(timestamp: number, calls: Array<[string, string, Record<string, unknown>]>, usage: Record<string, number> = {}) {
	return {
		role: "assistant",
		timestamp,
		content: calls.map(([id, name, args]) => ({ type: "toolCall", id, name, arguments: args })),
		usage: { input: 100, output: 10, cacheWrite: 5, cacheRead: 20, ...usage },
		durationMs: 500,
	};
}

function toolResult(toolCallId: string, timestamp: number, isError = false) {
	return { role: "toolResult", toolCallId, timestamp, isError };
}

test("RunLedger handles zero calls and outside placements", () => {
	const ledger = new RunLedger();
	ledger.rebuild([], true);
	assert.equal(ledger.placementOf("missing").kind, "outside");
	ledger.settle();
	assert.equal(ledger.placementOf("missing").kind, "outside");
});

test("RunLedger tracks one call through pending, running and done", () => {
	const ledger = new RunLedger();
	ledger.ingest({ role: "user", timestamp: 1000 });
	ledger.ingest(assistant(2000, [["c1", "read", { path: "a.ts" }]]));
	const pending = ledger.placementOf("c1");
	assert.equal(pending.kind, "ledger");
	if (pending.kind === "ledger") {
		assert.equal(pending.run.calls[0]?.state.kind, "pending");
		assert.equal(pending.run.turns, 1);
		assert.equal(pending.run.usage.input, 105);
		assert.equal(pending.run.usage.output, 10);
		assert.equal(pending.run.usage.cacheRead, 20);
	}
	ledger.markRunning("c1", 2500);
	const running = ledger.placementOf("c1");
	if (running.kind === "ledger") {
		assert.deepEqual(running.run.calls[0]?.state, { kind: "running", startedAt: 2500 });
	}
	ledger.ingest(toolResult("c1", 3000));
	const done = ledger.placementOf("c1");
	if (done.kind === "ledger") {
		assert.equal(done.run.calls[0]?.state.kind, "done");
		assert.equal(done.run.lastActivityAt, 3000);
		assert.equal(done.run.settled, false);
	}
	ledger.settle();
	const settled = ledger.placementOf("c1");
	if (settled.kind === "ledger") {
		assert.equal(settled.run.settled, true);
	}
});

test("RunLedger counts turns, failures, cancellations and hides earlier calls", () => {
	const ledger = new RunLedger();
	ledger.ingest({ role: "user", timestamp: 1000 });
	ledger.ingest(assistant(2000, [["c1", "read", {}], ["c2", "bash", { command: "npm test" }]]));
	ledger.ingest(toolResult("c1", 3000));
	ledger.ingest(toolResult("c2", 4000, true));
	ledger.ingest(assistant(5000, [["c3", "edit", { path: "x" }], ["c4", "read", {}]]));
	ledger.ingest({ role: "assistant", timestamp: 6000, content: [{ type: "text", text: "done" }], usage: {} });
	ledger.settle();

	const placement = ledger.placementOf("c4");
	assert.equal(placement.kind, "ledger");
	if (placement.kind === "ledger") {
		assert.equal(placement.run.turns, 2);
		assert.equal(placement.run.calls.length, 4);
		assert.equal(placement.run.calls[1]?.state.kind, "failed");
		assert.equal(placement.run.calls[2]?.state.kind, "cancelled");
		assert.equal(placement.run.calls[3]?.state.kind, "cancelled");
	}
	assert.equal(ledger.placementOf("c1").kind, "hidden");
	assert.equal(ledger.placementOf("c2").kind, "hidden");
	assert.equal(ledger.placementOf("c3").kind, "hidden");
});

test("RunLedger opens a new run after a user message and rebuilds from entries", () => {
	const ledger = new RunLedger();
	const entries = [
		{ type: "message", message: { role: "user", timestamp: 1000 } },
		{ type: "message", message: assistant(2000, [["c1", "read", {}]]) },
		{ type: "message", message: toolResult("c1", 3000) },
		{ type: "message", message: { role: "user", timestamp: 4000 } },
		{ type: "message", message: assistant(5000, [["c2", "bash", { command: "ls" }]]) },
		{ type: "message", message: toolResult("c2", 6000) },
	];
	ledger.rebuild(entries, true);
	const first = ledger.placementOf("c1");
	const second = ledger.placementOf("c2");
	assert.equal(first.kind, "ledger");
	assert.equal(second.kind, "ledger");
	if (first.kind === "ledger" && second.kind === "ledger") {
		assert.notEqual(first.run, second.run);
		assert.equal(first.run.settled, true);
		assert.equal(second.run.settled, true);
		assert.equal(second.run.startedAt, 4000);
	}
});

test("RunLedger ingestPartial updates args and deduplicates by call id", () => {
	const ledger = new RunLedger();
	ledger.ingestPartial({
		role: "assistant",
		timestamp: 2000,
		content: [{ type: "toolCall", id: "c1", name: "bash", arguments: { command: "ec" } }],
	});
	ledger.ingest({
		role: "assistant",
		timestamp: 2100,
		content: [{ type: "toolCall", id: "c1", name: "bash", arguments: { command: "echo hi" } }],
		usage: {},
	});
	const placement = ledger.placementOf("c1");
	assert.equal(placement.kind, "ledger");
	if (placement.kind === "ledger") {
		assert.equal(placement.run.calls.length, 1);
		assert.equal(placement.run.turns, 1);
		assert.equal(placement.run.calls[0]?.args.command, "echo hi");
	}
});

test("RunLedger processes 1000 calls in under 50ms", () => {
	const ledger = new RunLedger();
	const calls: Array<[string, string, Record<string, unknown>]> = [];
	const entries: unknown[] = [{ type: "message", message: { role: "user", timestamp: 0 } }];
	for (let index = 0; index < 1000; index += 1) {
		calls.push([`c${index}`, index % 2 === 0 ? "read" : "bash", { path: `file-${index}.ts` }]);
	}
	entries.push({ type: "message", message: { role: "assistant", timestamp: 1, content: calls.map(([id, name, args]) => ({ type: "toolCall", id, name, arguments: args })), usage: { input: 1000, output: 100, cacheRead: 0, cacheWrite: 0 }, durationMs: 0 } });
	for (let index = 0; index < 1000; index += 1) {
		entries.push({ type: "message", message: { role: "toolResult", toolCallId: `c${index}`, timestamp: 2 + index, isError: false } });
	}
	ledger.rebuild(entries, true);
	const samples: number[] = [];
	for (let run = 0; run < 5; run += 1) {
		const start = performance.now();
		ledger.rebuild(entries, true);
		samples.push(performance.now() - start);
	}
	const elapsed = Math.min(...samples);
	assert.equal(ledger.placementOf("c999").kind, "ledger");
	assert.ok(elapsed < 50, `ledger rebuild took ${elapsed.toFixed(1)}ms`);
});
