import { performance } from "node:perf_hooks";
import { renderLedgerLines } from "../src/aggregate/ledger-view.ts";
import { RunLedger } from "../src/aggregate/runs.ts";
import { buildInspectorSettings, TOOL_DISPLAY_MODAL_TABS } from "../src/config-modal.ts";
import { SplitPaneInspectorModal } from "../src/settings-inspector-modal.ts";
import { DEFAULT_TOOL_DISPLAY_CONFIG } from "../src/types.ts";
import { WrappedPreviewText } from "../src/wrapped-preview.ts";

const THEME = {
	fg: (_color: string, text: string): string => text,
	bold: (text: string): string => text,
	bg: (_color: string, text: string): string => text,
};

function measure(iterations: number, run: () => void): number {
	const start = performance.now();
	for (let index = 0; index < iterations; index += 1) {
		run();
	}
	return (performance.now() - start) / iterations;
}

function makeEntries(count: number): unknown[] {
	const entries: unknown[] = [{ type: "message", message: { role: "user", timestamp: 0 } }];
	const content = Array.from({ length: count }, (_, index) => ({
		type: "toolCall",
		id: `c${index}`,
		name: index % 2 === 0 ? "read" : "bash",
		arguments: { path: `file-${index}.ts`, command: `echo ${index}` },
	}));
	entries.push({
		type: "message",
		message: {
			role: "assistant",
			timestamp: 1,
			content,
			usage: { input: 1200, output: 300, cacheRead: 100, cacheWrite: 200 },
			durationMs: 1000,
		},
	});
	for (let index = 0; index < count; index += 1) {
		entries.push({
			type: "message",
			message: { role: "toolResult", toolCallId: `c${index}`, timestamp: 2 + index, isError: false },
		});
	}
	return entries;
}

const entries = makeEntries(1000);
const ledger = new RunLedger();
const ledgerRebuildMs = measure(10, () => ledger.rebuild(entries, true));
ledger.rebuild(entries, true);
const placement = ledger.placementOf("c999");
if (placement.kind !== "ledger") {
	throw new Error("benchmark setup failed");
}
const run = placement.run;
const ledgerViewMs = measure(100, () => {
	renderLedgerLines(run, DEFAULT_TOOL_DISPLAY_CONFIG.aggregateReceipt, THEME, 2000);
});
const wrappedPreviewMs = measure(200, () => {
	new WrappedPreviewText({
		bodyLines: ["x".repeat(10_000)],
		tail: "",
		rowLimit: 6,
		expanded: false,
		formatOmitted: (text) => text,
	}).render(40);
});
const modal = new SplitPaneInspectorModal(
	{
		getSettings: () => buildInspectorSettings(DEFAULT_TOOL_DISPLAY_CONFIG, { hasMcpTooling: true, hasRtkOptimizer: true }),
		onChange: () => {},
		onClose: () => {},
		tabs: TOOL_DISPLAY_MODAL_TABS,
		getLivePreview: () => ["▸ Read src/app.ts"],
	},
	THEME,
);
const modalRenderMs = measure(200, () => {
	modal.render(80);
});

console.log(`ledger.rebuild 1000 calls: ${ledgerRebuildMs.toFixed(3)} ms/op`);
console.log(`ledger.view 1000 calls: ${ledgerViewMs.toFixed(4)} ms/op`);
console.log(`wrappedPreview 10k chars @40 cols: ${wrappedPreviewMs.toFixed(3)} ms/op`);
console.log(`modal.render @80 cols: ${modalRenderMs.toFixed(3)} ms/op`);
