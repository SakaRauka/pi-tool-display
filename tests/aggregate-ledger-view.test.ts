import assert from "node:assert/strict";
import test from "node:test";
import {
	fitLedgerLines,
	formatTokenCount,
	ledgerHeader,
	liveCallLine,
	receiptLine,
	renderLedgerLines,
} from "../src/aggregate/ledger-view.ts";
import type { Run } from "../src/aggregate/runs.ts";
import { DEFAULT_TOOL_DISPLAY_CONFIG } from "../src/types.ts";

const THEME = {
	fg: (color: string, text: string) => `<${color}>${text}</${color}>`,
	bold: (text: string) => `<b>${text}</b>`,
};

function makeRun(overrides: Partial<Run> = {}): Run {
	return {
		startedAt: 1_000,
		lastActivityAt: 8_000,
		turns: 2,
		settled: true,
		usage: { input: 12_400, output: 3_100, cacheRead: 8_200 },
		calls: [
			{ id: "c1", toolName: "read", args: { path: "~/.pi/agent/file.ts" }, state: { kind: "done" } },
			{ id: "c2", toolName: "bash", args: { command: "npm test\necho more" }, state: { kind: "done" } },
		],
		...overrides,
	};
}

test("ledgerHeader shows running and settled marks, tool counts and failures", () => {
	const running = makeRun({ settled: false, calls: [{ id: "c1", toolName: "bash", args: {}, state: { kind: "running", startedAt: 5_000 } }] });
	const live = ledgerHeader(running, THEME);
	assert.match(live, /<accent>●<\/accent>/);
	assert.match(live, /1 call · 2 turns/);
	assert.match(live, /<accent>bash<\/accent>/);

	const done = ledgerHeader(
		makeRun({
			calls: [
				{ id: "c1", toolName: "read", args: {}, state: { kind: "done" } },
				{ id: "c2", toolName: "bash", args: {}, state: { kind: "failed" } },
				{ id: "c3", toolName: "bash", args: {}, state: { kind: "cancelled" } },
			],
		}),
		THEME,
	);
	assert.match(done, /<success>✓<\/success>/);
	assert.match(done, /<accent>bash<\/accent> <muted>×2<\/muted>/);
	assert.match(done, /<error>1 failed<\/error>/);
	assert.match(done, /<warning>1 cancelled<\/warning>/);
});

test("liveCallLine shows the running call target and elapsed time", () => {
	const line = liveCallLine(
		{ id: "c1", toolName: "bash", args: { command: "npm test\nsecond" }, state: { kind: "running", startedAt: 5_000 } },
		THEME,
		8_000,
	);
	assert.match(line, /<toolTitle>bash<\/toolTitle>/);
	assert.match(line, /npm test/);
	assert.equal(line.includes("second"), false);
	assert.match(line, /3s/);
	assert.equal(liveCallLine(undefined, THEME, 0), "");
});

test("receiptLine honors receipt flags and omits missing data", () => {
	const line = receiptLine(makeRun(), DEFAULT_TOOL_DISPLAY_CONFIG.aggregateReceipt, THEME);
	assert.match(line, /took 7s/);
	assert.match(line, /tok ↑12\.4k ↓3\.1k/);
	assert.match(line, /cache read 8\.2k/);
	assert.match(line, /at \d{4}-\d{2}-\d{2} /);

	const noFlags = receiptLine(makeRun(), { duration: false, tokens: false, cacheReads: false, localTime: false }, THEME);
	assert.equal(noFlags, "");

	const noUsage = receiptLine(
		makeRun({ usage: { input: 0, output: 0, cacheRead: 0 }, lastActivityAt: 0 }),
		DEFAULT_TOOL_DISPLAY_CONFIG.aggregateReceipt,
		THEME,
	);
	assert.match(noUsage, /took/);
	assert.equal(noUsage.includes("tok"), false);
	assert.equal(noUsage.includes("cache read"), false);
	assert.equal(noUsage.includes("at "), false);

	const durationOnly = receiptLine(
		makeRun(),
		{ duration: true, tokens: false, cacheReads: false, localTime: false },
		THEME,
	);
	assert.match(durationOnly, /^<muted>took 7s<\/muted>$/);
});

test("renderLedgerLines renders live and settled views", () => {
	const settled = renderLedgerLines(makeRun(), DEFAULT_TOOL_DISPLAY_CONFIG.aggregateReceipt, THEME, 9_000);
	assert.equal(settled.length, 2);
	assert.match(settled[0] ?? "", /✓/);
	assert.match(settled[1] ?? "", /took 7s/);

	const live = renderLedgerLines(
		makeRun({ settled: false, calls: [{ id: "c1", toolName: "read", args: { path: "a.ts" }, state: { kind: "running", startedAt: 7_000 } }] }),
		DEFAULT_TOOL_DISPLAY_CONFIG.aggregateReceipt,
		THEME,
		9_000,
	);
	assert.equal(live.length, 2);
	assert.match(live[0] ?? "", /●/);
	assert.match(live[1] ?? "", /a\.ts/);
	assert.match(live[1] ?? "", /2s/);
});

test("formatTokenCount and narrow width fitting", () => {
	assert.equal(formatTokenCount(999), "999");
	assert.equal(formatTokenCount(12400), "12.4k");
	assert.equal(formatTokenCount(2_000_000), "2M");
	const lines = fitLedgerLines(["short", "a very long ledger line that exceeds width"], 12);
	assert.ok(lines.every((line) => line.length <= 12));
	assert.equal(lines[1]?.endsWith("…"), true);
});
