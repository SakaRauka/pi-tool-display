import assert from "node:assert/strict";
import test from "node:test";
import { WrappedPreviewText } from "../src/wrapped-preview.ts";

function renderPreview(line: string, width: number, rowLimit: number, expanded = false): readonly string[] {
	return new WrappedPreviewText({
		bodyLines: [line],
		tail: "",
		rowLimit,
		expanded,
		formatOmitted: (text) => text,
	}).render(width);
}

test("WrappedPreviewText caps wrapped rows for a 10k-character line across widths", () => {
	const line = "x".repeat(10_000);
	for (const width of [20, 40, 120]) {
		const lines = renderPreview(line, width, 6);
		assert.ok(lines.length <= 9, `width ${width} rendered ${lines.length} rows`);
		const rendered = lines.join("\n");
		const collapsed = rendered.replace(/\s+/g, " ");
		assert.match(collapsed, /more wrapped row/);
		assert.match(collapsed, /Ctrl\+O to expand/);
		assert.equal(rendered.includes("x".repeat(width * 7)), false);
	}
});

test("WrappedPreviewText drops the Ctrl+O hint when expanded", () => {
	const lines = renderPreview("x".repeat(10_000), 80, 6, true);
	const rendered = lines.join("\n");
	assert.match(rendered, /more wrapped row/);
	assert.equal(rendered.includes("Ctrl+O"), false);
	assert.ok(lines.length <= 8);
});

test("WrappedPreviewText leaves short previews untouched", () => {
	const lines = renderPreview("short line", 80, 6);
	assert.equal(lines.join("\n").trim(), "short line");
});

test("WrappedPreviewText rowLimit 0 keeps every wrapped row", () => {
	const lines = renderPreview("x".repeat(1000), 80, 0);
	assert.equal(lines.length, 13);
});
