import { performance } from "node:perf_hooks";
import { Container, Text } from "@earendil-works/pi-tui";
import { renderLedgerLines } from "../src/aggregate/ledger-view.ts";
import { BashCallText } from "../src/bash-display.ts";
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
const steadyPreview = new WrappedPreviewText({
	bodyLines: ["x".repeat(10_000)],
	tail: "",
	rowLimit: 6,
	expanded: false,
	formatOmitted: (text) => text,
});
steadyPreview.render(40);
const steadyPreviewMs = measure(1000, () => {
	steadyPreview.render(40);
});
const longCommand = `${"echo line\n".repeat(500)}echo end`;
const steadyBashCall = new BashCallText("", 0);
steadyBashCall.setCappedText(longCommand, 3, (hidden) => `… +${hidden} lines`);
steadyBashCall.render(120);
const steadyBashCallMs = measure(1000, () => {
	steadyBashCall.render(120);
});
const frameContainer = new Container();
for (let index = 0; index < 850; index += 1) {
	const command = `echo ${index}\necho second line\necho third line\necho fourth line`;
	const callText = new BashCallText("", 0);
	callText.setCappedText(`$ ${command}`, 3, (hidden) => `… +${hidden} lines`);
	frameContainer.addChild(callText);
	const shown = Array.from({ length: 10 }, (_, lineIndex) => `line ${lineIndex}: ${"lorem ipsum dolor sit amet ".repeat(6)}`);
	frameContainer.addChild(
		new WrappedPreviewText({
			bodyLines: shown,
			tail: "",
			rowLimit: 10,
			expanded: false,
			formatOmitted: (text) => text,
		}),
	);
}
frameContainer.render(120);
const lagFrameMs = measure(10, () => {
	frameContainer.render(120);
});
const oldFrameContainer = new Container();
for (let index = 0; index < 850; index += 1) {
	oldFrameContainer.addChild(new Text(`$ echo ${index}\necho second line`, 0, 0));
	const shown = Array.from({ length: 10 }, (_, lineIndex) => `line ${lineIndex}: ${"lorem ipsum dolor sit amet ".repeat(6)}`);
	oldFrameContainer.addChild(new Text(shown.join("\n"), 0, 0));
}
oldFrameContainer.render(120);
const oldLagFrameMs = measure(10, () => {
	oldFrameContainer.render(120);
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
console.log(`wrappedPreview 10k chars @40 cols (first render): ${wrappedPreviewMs.toFixed(3)} ms/op`);
console.log(`wrappedPreview steady frame @40 cols: ${steadyPreviewMs.toFixed(4)} ms/op`);
console.log(`bashCall steady frame (6k command) @120 cols: ${steadyBashCallMs.toFixed(4)} ms/op`);
console.log(`lag frame 850 bash calls+results @120 cols: ${lagFrameMs.toFixed(3)} ms/frame`);
console.log(`reference plain Text frame (0.5.0 style): ${oldLagFrameMs.toFixed(3)} ms/frame`);
console.log(`modal.render @80 cols: ${modalRenderMs.toFixed(3)} ms/op`);
